const xlsx = require('xlsx');
const path = require('path');
const fs = require('fs');

function generateTemplate() {
  const wb = xlsx.utils.book_new();

  // 1. Sheet 1: Opportunity_Upload_Template with sample data
  const headers = [
    'Campaign',
    'Team',
    'AM',
    'Customer Name',
    'Status',
    'Opportunity Name',
    'Revenue',
    'FiscalQuarter',
    'EndDate',
    'Remarks',
    'MainLineItem(Details)',
    'Seats(Details)',
    'Segment(Details)',
    'Copilot Seats Eligible'
  ];

  const sampleRows = [
    [
      'H2 CSP New Logo',
      'Eddie',
      'Ameer Firdaus',
      'PETRONAS DIGITAL SDN BHD',
      'In Progress',
      'FY26-Q1 - AT w/ AB - M365 Business Premium',
      24500.00,
      'FY26-Q1',
      '2025-08-31',
      'Meeting scheduled with CIO regarding Copilot adoption',
      'M365 Business Premium, Copilot for M365',
      85,
      'Enterprise',
      'Yes'
    ],
    [
      'General Renewals',
      'Lily',
      'Muhammad Syafiq Mahadzir',
      'SIME DARBY BERHAD',
      'Quoted',
      'FY25-Q4 - AT w/ MB - Power BI Pro & E5',
      58200.00,
      'FY25-Q4',
      '2025-06-30',
      'Formal quotation submitted; awaiting PO issuance',
      'Power BI Pro, Office 365 E5',
      250,
      'Enterprise',
      'Yes'
    ],
    [
      'General Renewals',
      'Edwin',
      'Effa Syedyusof',
      'MALAYSIA AIRLINES BERHAD',
      'Open',
      'FY26-Q2 - AT w/ AB - M365 Business Standard',
      8900.00,
      'FY26-Q2',
      '2025-11-15',
      'Initial renewal notice sent to IT procurement',
      'M365 Business Standard Commercial',
      60,
      'SMCC',
      'No'
    ]
  ];

  const ws1Data = [headers, ...sampleRows];
  const ws1 = xlsx.utils.aoa_to_sheet(ws1Data);

  // Set column widths
  ws1['!cols'] = [
    { wch: 20 }, // Campaign
    { wch: 12 }, // Team
    { wch: 26 }, // AM
    { wch: 32 }, // Customer Name
    { wch: 16 }, // Status
    { wch: 45 }, // Opportunity Name
    { wch: 15 }, // Revenue
    { wch: 14 }, // FiscalQuarter
    { wch: 14 }, // EndDate
    { wch: 45 }, // Remarks
    { wch: 35 }, // MainLineItem
    { wch: 14 }, // Seats
    { wch: 16 }, // Segment
    { wch: 22 }  // Copilot Seats Eligible
  ];

  xlsx.utils.book_append_sheet(wb, ws1, 'Opportunity_Upload_Template');

  // 2. Sheet 2: Field_Guide_&_Instructions
  const guideHeaders = [
    'Column Name',
    'Where It Appears in App',
    'Required?',
    'Allowed Values / Format',
    'Operational Guidance & Instructions'
  ];

  const guideRows = [
    [
      'Campaign',
      'Top Filter Dropdown & Metadata',
      'Yes',
      'Text (e.g. General Renewals, H2 CSP New Logo)',
      'Identifies the marketing/sales initiative. Filterable in the top filter bar.'
    ],
    [
      'Team',
      'Visible in 7-Column Table & Filters',
      'Yes',
      'Eddie | Lily | Edwin | Others',
      'Directly displayed as a badge in column 1 of the simplified Opportunity table.'
    ],
    [
      'AM',
      'Visible in 7-Column Table & Filters',
      'Yes',
      'Account Manager Name (or "To Be Assigned")',
      'Account Manager owner. If blank or "To Be Assigned", appears with yellow assignment badge.'
    ],
    [
      'Customer Name',
      'Visible in 7-Column Table',
      'Yes',
      'Client / Account Legal Name',
      'Company name displayed in column 3. Globally searchable in top search bar.'
    ],
    [
      'Status',
      'Visible in 7-Column Table (Dropdown)',
      'Yes',
      'Open | In Progress | Quoted | Won | Appointment | Call attempt | Email sent | Follow Up | Active-existing | No remarks yet | Lost | Rejected | Unreachable',
      'Must match one of the 13 authoritative corporate statuses. Automatically categorized into 4 macro buckets (Open, In Progress, Confirmed, Lost).'
    ],
    [
      'Opportunity Name',
      'Visible in 7-Column Table',
      'Yes',
      'e.g. [FQ] - AT w/ [AB/MB] - [LineItem]',
      'Descriptive deal name displayed in column 5 of the table.'
    ],
    [
      'Revenue',
      'Remarks & Details Flyout Inspector',
      'Optional',
      'Numeric (e.g. 15000 or 15000.50)',
      'Deal value in currency. Evaluated in analytics, macro gauges, and displayed in the Remarks & Details Inspector.'
    ],
    [
      'FiscalQuarter',
      'Remarks & Details Inspector & Top Filter',
      'Optional',
      'e.g. FY25-Q3, FY25-Q4, FY26-Q1, FY26-Q2, FY26-Q3, FY26-Q4',
      'Target closing quarter. Filterable in the top filter bar.'
    ],
    [
      'EndDate',
      'Remarks & Details Flyout Inspector',
      'Optional',
      'YYYY-MM-DD or Excel date format',
      'Subscription expiration or expected deal closing date.'
    ],
    [
      'Remarks',
      'Remarks & Details Flyout Inspector',
      'Optional',
      'Text notes / follow-up log',
      'Initial qualitative remarks. Visible in the interactive timeline inside the Remarks & Details Inspector.'
    ],
    [
      'MainLineItem(Details)',
      'Remarks & Details Flyout Inspector',
      'Optional',
      'Text (e.g. M365 Business Premium, Azure)',
      'Specific product SKUs or services included in the opportunity.'
    ],
    [
      'Seats(Details)',
      'Remarks & Details Flyout Inspector',
      'Optional',
      'Integer number of user licenses (e.g. 50)',
      'Total license count. Aggregated in "Total Tracked Seats" KPI card.'
    ],
    [
      'Segment(Details)',
      'Remarks & Details Flyout Inspector & Top Filter',
      'Optional',
      'SMCC | SMB | Enterprise | Government',
      'Customer commercial classification. Filterable in the top filter bar.'
    ],
    [
      'Copilot Seats Eligible',
      'Remarks & Details Flyout Inspector',
      'Optional',
      'Yes | No',
      'Identifies accounts qualified for Microsoft 365 Copilot.'
    ]
  ];

  const ws2Data = [guideHeaders, ...guideRows];
  const ws2 = xlsx.utils.aoa_to_sheet(ws2Data);

  ws2['!cols'] = [
    { wch: 22 }, // Column Name
    { wch: 32 }, // Where It Appears
    { wch: 12 }, // Required
    { wch: 35 }, // Allowed Values
    { wch: 60 }  // Operational Guidance
  ];

  xlsx.utils.book_append_sheet(wb, ws2, 'Field_Guide_&_Instructions');

  // Ensure output directory exists
  const clientTemplatesDir = path.join(__dirname, '../src/client/templates');
  if (!fs.existsSync(clientTemplatesDir)) {
    fs.mkdirSync(clientTemplatesDir, { recursive: true });
  }

  const outPath1 = path.join(clientTemplatesDir, 'Opportunity_Upload_Template.xlsx');
  const outPath2 = path.join(__dirname, '../Opportunity_Upload_Template.xlsx');

  xlsx.writeFile(wb, outPath1);
  xlsx.writeFile(wb, outPath2);
  console.log('[Template Generator] Created template at:', outPath1);
  console.log('[Template Generator] Created template at:', outPath2);
}

generateTemplate();

