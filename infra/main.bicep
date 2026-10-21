// ============================================================================
// Azure Bicep Infrastructure Template — Enterprise Private Networking
// Noventiq Malaysia Pipeline Tracker App
// ============================================================================

@description('Environment name (dev or prod)')
@allowed(['dev', 'prod'])
param environment string = 'dev'

@description('Azure Region for resource deployment')
param location string = resourceGroup().location

@description('Application name prefix')
param appNamePrefix string = 'noventiq-pipetrack'

@description('Azure SQL Server Administrator Login (Used as backup admin)')
param sqlAdminLogin string = 'sqladmin_pipetrack'

@description('Azure SQL Server Administrator Password')
@secure()
param sqlAdminPassword string

// Variables
var appServiceName = '${appNamePrefix}-${environment}'
var appServicePlanName = 'asp-${appNamePrefix}-${environment}'
var sqlServerName = 'sql-${appNamePrefix}-${environment}'
var sqlDbName = 'sqldb-${appNamePrefix}-${environment}'
var storageAccountName = 'st${take(replace(appNamePrefix, '-', ''), 14)}${environment}'
var vnetName = 'vnet-${appNamePrefix}-${environment}'
var appInsightsName = 'appi-${appNamePrefix}-${environment}'
var keyVaultName = 'kv-${take(appNamePrefix, 16)}-${environment}'

// 1. Log Analytics Workspace
resource logAnalytics 'Microsoft.OperationalInsights/workspaces@2022-10-01' = {
  name: 'log-${appNamePrefix}-${environment}'
  location: location
  properties: {
    sku: {
      name: 'PerGB2018'
    }
    retentionInDays: 30
  }
}

// 2. Application Insights
resource appInsights 'Microsoft.Insights/components@2020-02-02' = {
  name: appInsightsName
  location: location
  kind: 'web'
  properties: {
    Application_Type: 'web'
    WorkspaceResourceId: logAnalytics.id
  }
}

// 3. Virtual Network with Dedicated Subnets
resource vnet 'Microsoft.Network/virtualNetworks@2023-05-01' = {
  name: vnetName
  location: location
  properties: {
    addressSpace: {
      addressPrefixes: [
        '10.0.0.0/16'
      ]
    }
    subnets: [
      {
        name: 'snet-appservice'
        properties: {
          addressPrefix: '10.0.1.0/24'
          delegations: [
            {
              name: 'delegation-appservice'
              properties: {
                serviceName: 'Microsoft.Web/serverfarms'
              }
            }
          ]
        }
      }
      {
        name: 'snet-privateendpoints'
        properties: {
          addressPrefix: '10.0.2.0/24'
          privateEndpointNetworkPolicies: 'Disabled'
        }
      }
    ]
  }
}

// 4. Storage Account for Raw Excel Files
resource storageAccount 'Microsoft.Storage/storageAccounts@2023-01-01' = {
  name: storageAccountName
  location: location
  sku: {
    name: 'Standard_LRS'
  }
  kind: 'StorageV2'
  properties: {
    allowBlobPublicAccess: false
    minimumTlsVersion: 'TLS1_2'
    supportsHttpsTrafficOnly: true
  }
}

resource blobService 'Microsoft.Storage/storageAccounts/blobServices@2023-01-01' = {
  parent: storageAccount
  name: 'default'
}

resource excelUploadsContainer 'Microsoft.Storage/storageAccounts/blobServices/containers@2023-01-01' = {
  parent: blobService
  name: 'raw-excel-uploads'
  properties: {
    publicAccess: 'None'
  }
}

// 5. Azure SQL Logical Server (Public Network Access Disabled in Prod)
resource sqlServer 'Microsoft.Sql/servers@2023-05-01-preview' = {
  name: sqlServerName
  location: location
  properties: {
    administratorLogin: sqlAdminLogin
    administratorLoginPassword: sqlAdminPassword
    version: '12.0'
    minimalTlsVersion: '1.2'
    publicNetworkAccess: environment == 'dev' ? 'Enabled' : 'Disabled'
  }
}

// Azure SQL Database (Serverless General Purpose)
resource sqlDatabase 'Microsoft.Sql/servers/databases@2023-05-01-preview' = {
  parent: sqlServer
  name: sqlDbName
  location: location
  sku: {
    name: 'GP_S_Gen5'
    tier: 'GeneralPurpose'
    family: 'Gen5'
    capacity: 1
  }
  properties: {
    autoPauseDelay: environment == 'dev' ? 60 : 120
    minCapacity: json('0.5')
    maxSizeBytes: 34359738368
  }
}

// 6. Private Endpoint for Azure SQL
resource sqlPrivateEndpoint 'Microsoft.Network/privateEndpoints@2023-05-01' = {
  name: 'pe-sql-${appNamePrefix}-${environment}'
  location: location
  properties: {
    subnet: {
      id: '${vnet.id}/subnets/snet-privateendpoints'
    }
    privateLinkServiceConnections: [
      {
        name: 'plsc-sql'
        properties: {
          privateLinkServiceId: sqlServer.id
          groupIds: [
            'sqlServer'
          ]
        }
      }
    ]
  }
}

// Private DNS Zone for SQL
resource privateDnsZone 'Microsoft.Network/privateDnsZones@2020-06-01' = {
  name: 'privatelink.database.windows.net'
  location: 'global'
}

resource privateDnsLink 'Microsoft.Network/privateDnsZones/virtualNetworkLinks@2020-06-01' = {
  parent: privateDnsZone
  name: 'link-${appNamePrefix}-${environment}'
  location: 'global'
  properties: {
    virtualNetwork: {
      id: vnet.id
    }
    registrationEnabled: false
  }
}

resource privateDnsGroup 'Microsoft.Network/privateEndpoints/privateDnsZoneGroups@2023-05-01' = {
  parent: sqlPrivateEndpoint
  name: 'default'
  properties: {
    privateDnsZoneConfigs: [
      {
        name: 'config1'
        properties: {
          privateDnsZoneId: privateDnsZone.id
        }
      }
    ]
  }
}

// 7. Azure App Service Plan (Linux)
resource appServicePlan 'Microsoft.Web/serverfarms@2023-01-01' = {
  name: appServicePlanName
  location: location
  kind: 'linux'
  sku: {
    name: environment == 'dev' ? 'B1' : 'S1'
    tier: environment == 'dev' ? 'Basic' : 'Standard'
  }
  properties: {
    reserved: true
  }
}

// 8. Azure App Service (Linux Web App — Node.js 24 LTS)
resource appService 'Microsoft.Web/sites@2023-01-01' = {
  name: appServiceName
  location: location
  kind: 'app,linux'
  identity: {
    type: 'SystemAssigned'
  }
  properties: {
    serverFarmId: appServicePlan.id
    httpsOnly: true
    virtualNetworkSubnetId: '${vnet.id}/subnets/snet-appservice'
    siteConfig: {
      linuxFxVersion: 'NODE|24-lts'
      vnetRouteAllEnabled: true
      appSettings: [
        {
          name: 'NODE_ENV'
          value: environment == 'dev' ? 'development' : 'production'
        }
        {
          name: 'APPINSIGHTS_INSTRUMENTATIONKEY'
          value: appInsights.properties.InstrumentationKey
        }
        {
          name: 'APPLICATIONINSIGHTS_CONNECTION_STRING'
          value: appInsights.properties.ConnectionString
        }
        {
          name: 'STORAGE_ACCOUNT_NAME'
          value: storageAccount.name
        }
        {
          name: 'SQL_SERVER_NAME'
          value: sqlServer.properties.fullyQualifiedDomainName
        }
        {
          name: 'SQL_DATABASE_NAME'
          value: sqlDatabase.name
        }
      ]
    }
  }
}

// Outputs
output appServiceHostName string = appService.properties.defaultHostName
output sqlServerFqdn string = sqlServer.properties.fullyQualifiedDomainName
output appServicePrincipalId string = appService.identity.principalId
output vnetId string = vnet.id
