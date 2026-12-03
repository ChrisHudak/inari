// Inari: household finance kit. Shared constants and the sheet layout.
// Every file in this folder shares one global scope in Apps Script.

var INARI_VERSION = '0.2.3';

var TABS = {
  ledger: 'Ledger',
  pnl: 'P&L',
  balanceSheet: 'Balance Sheet',
  monthView: 'Month view',
  balances: 'Balances log',
  accounts: 'Accounts',
  categories: 'Categories',
  rules: 'Rules',
  bills: 'Bills',
  goals: 'Goals',
  profile: 'Profile',
  notes: 'Notes',
  settings: 'Settings',
};

// Column headers for every data tab. Order matters: code reads by header
// name, but new tabs are created in this order.
var HEADERS = {
  Ledger: ['Date', 'Month', 'Account', 'Merchant', 'Description', 'Amount', 'Group', 'Category', 'Type', 'Person', 'Notes', 'Source ID'],
  'Balances log': ['Month', 'As of', 'Account', 'Kind', 'Side', 'Balance', 'Source'],
  Accounts: ['Account', 'Owner', 'Kind', 'Institution', 'Sync', 'SimpleFIN ID', 'Balance', 'Balance date', 'APR %', 'Min payment', 'Due day', 'Promo ends', 'Notes'],
  Categories: ['Group', 'Category', 'Monthly plan', 'Tax', 'Notes'],
  Rules: ['Match', 'Group', 'Category', 'Type', 'Added by', 'Added'],
  Bills: ['Bill', 'Amount', 'Frequency', 'Due day', 'Next due', 'Account', 'Notes'],
  Goals: ['Goal', 'Type', 'Target amount', 'Target date', 'Account', 'Start date', 'Starting amount', 'Priority', 'Monthly needed', 'Current', 'Progress', 'Status', 'Notes'],
  Profile: ['Section', 'Question', 'Answer', 'Updated'],
  Notes: ['Date', 'Who', 'Note', 'Source'],
  Settings: ['Setting', 'Value', 'Notes'],
};

// Ledger types. Transfers (card payments, moves between own accounts,
// savings and investment contributions) never count as income or spending.
var TYPES = ['Income', 'Expense', 'Transfer'];

var ACCOUNT_KINDS = {
  asset: ['Checking', 'Savings', 'Investment', 'Retirement', 'Home', 'Vehicle', 'Other asset'],
  debt: ['Credit card', 'Loan', 'Mortgage', 'Other debt'],
};
var CASH_KINDS = ['Checking', 'Savings'];
var SYNC_MODES = ['Transactions', 'Balance only', 'Manual', 'Pending review', 'Ignore'];
var GOAL_TYPES = ['Debt payoff', 'Emergency fund', 'Retirement', 'Savings', 'Other'];

// The 12 standard groups every household shares. Subcategories are a
// starting point; Claude tailors them per household. Tax: true marks the
// fixed tax-related categories the year-end list depends on.
var DEFAULT_CATEGORIES = [
  ['Income', 'Paychecks'], ['Income', 'Side income'], ['Income', 'Interest and dividends'], ['Income', 'Other income'],
  ['Housing', 'Mortgage or rent'], ['Housing', 'HOA'], ['Housing', 'Repairs and maintenance'], ['Housing', 'Furniture'],
  ['Utilities and phone', 'Power and gas'], ['Utilities and phone', 'Water and trash'], ['Utilities and phone', 'Internet'], ['Utilities and phone', 'Cell phones'],
  ['Transportation', 'Car payment'], ['Transportation', 'Gas'], ['Transportation', 'Auto insurance'], ['Transportation', 'Maintenance'],
  ['Food', 'Groceries'], ['Food', 'Dining out'], ['Food', 'Coffee'],
  ['Health', 'Medical', true], ['Health', 'Dental'], ['Health', 'Pharmacy'], ['Health', 'Fitness'],
  ['Insurance', 'Life'], ['Insurance', 'Umbrella'], ['Insurance', 'Home'],
  ['Kids and family', 'Childcare', true], ['Kids and family', 'School'], ['Kids and family', 'Activities'],
  ['Personal and shopping', 'Clothing'], ['Personal and shopping', 'Household goods'], ['Personal and shopping', 'Subscriptions'],
  ['Fun and travel', 'Trips'], ['Fun and travel', 'Hobbies'], ['Fun and travel', 'Events'],
  ['Giving', 'Charitable', true], ['Giving', 'Gifts'],
  ['Debt costs', 'Interest'], ['Debt costs', 'Mortgage interest', true], ['Debt costs', 'Fees'],
];

var GROUPS = ['Income', 'Housing', 'Utilities and phone', 'Transportation', 'Food', 'Health', 'Insurance',
  'Kids and family', 'Personal and shopping', 'Fun and travel', 'Giving', 'Debt costs'];

var DEFAULT_SETTINGS = [
  ['household_name', '', 'Shown in report subjects, e.g. "The Smiths"'],
  ['report_recipients', '', 'Comma-separated emails that get every report'],
  ['weekly_report_hour', 15, 'Hour (0-23) on Sunday for the weekly email'],
  ['alerts', 'On', 'On or Off'],
  ['low_balance_threshold', 500, 'Alert when a checking or savings account is projected below this'],
  ['large_charge_threshold', 500, 'Alert on any single charge at least this big'],
  ['backfill_days', 89, 'History pulled the first time an account syncs (max 89)'],
  ['update_source', 'ChrisHudak/inari', 'GitHub repo updates come from'],
  ['script_version', '', 'Set by Inari'],
  ['setup_stage', 'Not started', 'Set by Claude: Not started, Part 1, Part 2, Done'],
  ['last_sync', '', 'Set by Inari'],
  ['last_sync_result', '', 'Set by Inari'],
  ['archive', '', 'Set to Yes in archived copies so they never sync or email'],
];

function isAssetKind(kind) {
  return ACCOUNT_KINDS.asset.indexOf(kind) !== -1;
}
function isDebtKind(kind) {
  return ACCOUNT_KINDS.debt.indexOf(kind) !== -1;
}
