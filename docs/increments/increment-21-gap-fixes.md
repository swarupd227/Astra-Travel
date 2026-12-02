# Increment 21: gaps found in review

| Gap | What was done | Proof | Still open |
|---|---|---|---|
| Synthetic rates and forms recorded as filed | `synthetic` column, environment gate, quote, screen and document labels (ADR 0029) | rating and sample-data integration tests | Card programme documents and documents issued earlier carry no notice |
| Quotes never applied exclusion waivers or supplemental benefits | A plan benefit can name them; the manual must price them before publish | plans unit test | Sample plans sell neither |
| E05-F03-S02 cover extensions unbuilt | Rules, event, API and policy screen panel (ADR 0030) | extensions unit tests, servicing integration test | Sample plans file no extension; cause not checked against covered reasons |
| Sample accounts active without integration tests | Loader runs the tests for active accounts | sample-data integration test | Run the loader in Azure |
| No card migration to show | Loader sets one up with two rehearsals | sample-data integration test | Run the loader in Azure |
| Azure could not issue sandbox credentials | Admin client in the realm, API settings, secret | template builds | An existing realm needs `infra/azure/keycloak/credential-admin.mjs` run once by an administrator |
| AI agents not released | Not changed | | Evaluation runs use the model account; release needs a person's approval |
