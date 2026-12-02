/* global process, console, fetch, URLSearchParams */
/* eslint-disable no-console */
// The client the API uses to issue sandbox credentials: a service account that may manage clients in the realm.
// A new realm gets it from the realm file (make-realm.mjs). A realm that already exists is not imported again, so
// run this once, from your own machine, with the environment's secrets file:
//   node infra/azure/keycloak/credential-admin.mjs https://<keycloak host> var/azure/dev.secrets.json
// It signs in as the Keycloak administrator and prints no secret. Running it again changes nothing.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const CLIENT_ID = 'astra-credential-admin';

export const credentialAdmin = (secret) => ({
  clientId: CLIENT_ID,
  name: 'Issues sandbox credentials for the API',
  enabled: true,
  protocol: 'openid-connect',
  publicClient: false,
  clientAuthenticatorType: 'client-secret',
  secret,
  standardFlowEnabled: false,
  implicitFlowEnabled: false,
  directAccessGrantsEnabled: false,
  serviceAccountsEnabled: true,
});

export const credentialAdminUser = {
  username: `service-account-${CLIENT_ID}`,
  enabled: true,
  serviceAccountClientId: CLIENT_ID,
  clientRoles: { 'realm-management': ['manage-clients'] },
};

async function addToRealm(base, secrets) {
  const signIn = await fetch(`${base}/realms/master/protocol/openid-connect/token`, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'password',
      client_id: 'admin-cli',
      username: 'admin',
      password: secrets['keycloak-admin-password'],
    }),
  });
  if (!signIn.ok) throw new Error(`Keycloak refused the administrator (HTTP ${signIn.status}).`);
  const { access_token: token } = await signIn.json();
  const headers = { authorization: `Bearer ${token}`, 'content-type': 'application/json' };
  const call = async (method, path, body) => {
    const res = await fetch(`${base}/admin/realms/astra${path}`, {
      method,
      headers,
      body: body ? JSON.stringify(body) : undefined,
    });
    if (!res.ok) throw new Error(`${method} ${path}: HTTP ${res.status}`);
    return res.status === 200 ? res.json() : null;
  };
  const find = (clientId) => call('GET', `/clients?clientId=${clientId}`);
  if (!(await find(CLIENT_ID)).length)
    await call('POST', '/clients', credentialAdmin(secrets['idp-admin-client-secret']));
  const [client] = await find(CLIENT_ID);
  const [management] = await find('realm-management');
  const user = await call('GET', `/clients/${client.id}/service-account-user`);
  const role = await call('GET', `/clients/${management.id}/roles/manage-clients`);
  await call('POST', `/users/${user.id}/role-mappings/clients/${management.id}`, [role]);
  console.log(`${CLIENT_ID} is in the realm and may manage clients.`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const [base, file] = process.argv.slice(2);
  if (!base || !file) throw new Error('Give the Keycloak address and the secrets file.');
  const secrets = JSON.parse(readFileSync(file, 'utf8'));
  if (!secrets['idp-admin-client-secret'])
    throw new Error(
      'The secrets file has no idp-admin-client-secret: deploy the environment first.',
    );
  await addToRealm(base.replace(/\/$/, ''), secrets);
}
