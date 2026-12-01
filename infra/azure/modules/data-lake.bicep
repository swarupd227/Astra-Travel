// A Data Lake Storage Gen2 container that the worker delivers loads to (E14-F03-S05), for environments that have no
// enterprise data platform to deliver to. Where one exists, give its container's address as dataPlatformUrl instead.
// Reachable only privately, and only by identity: there is no key access.
param location string
param name string
param writerPrincipalId string
@allowed(['Standard_LRS', 'Standard_ZRS', 'Standard_GZRS'])
param redundancy string
param endpointSubnetId string
param dnsZoneId string
param tags object

resource account 'Microsoft.Storage/storageAccounts@2024-01-01' = {
  name: take('${toLower(replace(name, '-', ''))}lake${uniqueString(resourceGroup().id)}', 24)
  location: location
  tags: tags
  kind: 'StorageV2'
  sku: { name: redundancy }
  properties: {
    isHnsEnabled: true
    minimumTlsVersion: 'TLS1_2'
    supportsHttpsTrafficOnly: true
    allowBlobPublicAccess: false
    allowSharedKeyAccess: false
    publicNetworkAccess: 'Disabled'
    networkAcls: { defaultAction: 'Deny', bypass: 'AzureServices' }
  }
}

resource blobs 'Microsoft.Storage/storageAccounts/blobServices@2024-01-01' = {
  parent: account
  name: 'default'
  properties: {
    deleteRetentionPolicy: { enabled: true, days: 30 }
  }
}

resource container 'Microsoft.Storage/storageAccounts/blobServices/containers@2024-01-01' = {
  parent: blobs
  name: 'travel'
}

// Storage Blob Data Contributor, on this container only.
resource write 'Microsoft.Authorization/roleAssignments@2022-04-01' = {
  name: guid(container.id, writerPrincipalId, 'blob-data-contributor')
  scope: container
  properties: {
    principalId: writerPrincipalId
    principalType: 'ServicePrincipal'
    roleDefinitionId: subscriptionResourceId('Microsoft.Authorization/roleDefinitions', 'ba92f5b4-2d11-453d-a403-e96b0029c9fe')
  }
}

module endpoint 'private-endpoint.bicep' = {
  name: '${name}-lake-endpoint'
  params: {
    location: location
    name: '${name}-lake'
    subnetId: endpointSubnetId
    serviceId: account.id
    groupId: 'blob'
    dnsZoneId: dnsZoneId
    tags: tags
  }
}

output url string = 'https://${account.name}.blob.${environment().suffixes.storage}/${container.name}'
