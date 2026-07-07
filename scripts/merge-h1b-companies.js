// One-off merge of the "Top 100 H1B 2026" company list into config/companies.json
// Source: https://docs.google.com/spreadsheets/d/1DfqQEbsN9bcoAir7rx8T_0_p4g_HNDoWMBNPdvuSJbc
// Entries already present in companies.json (by parent company) were manually
// identified and excluded; only genuinely new companies are appended below.
const fs = require('fs')
const path = require('path')

const configPath = path.join(__dirname, '../config/companies.json')

const NEW_COMPANIES = [
  { name: 'Ernst & Young US LLP', careersUrl: 'https://www.ey.com/en_us/careers' },
  { name: 'Compunnel Software Group Inc', careersUrl: 'https://www.compunnel.com/careers/' },
  { name: 'Citibank N.A.', careersUrl: 'https://jobs.citi.com' },
  { name: 'TikTok', careersUrl: 'https://careers.tiktok.com' },
  { name: 'Tech Mahindra Americas Inc', careersUrl: 'https://www.techmahindra.com/en-in/careers/' },
  { name: 'Mphasis Corporation', careersUrl: 'https://careers.mphasis.com' },
  { name: 'Bloomberg LP', careersUrl: 'https://www.bloomberg.com/company/careers/' },
  { name: 'CGI Technologies and Solutions Inc', careersUrl: 'https://www.cgi.com/us/en-us/careers' },
  { name: 'Charter Communications Inc', careersUrl: 'https://jobs.spectrum.com' },
  { name: 'McKinsey & Company', careersUrl: 'https://www.mckinsey.com/careers' },
  { name: 'PwC Advisory Services LLC', careersUrl: 'https://www.pwc.com/us/en/careers.html' },
  { name: 'UST Global Inc', careersUrl: 'https://www.ust.com/en/careers' },
  { name: 'Barclays Services Corp', careersUrl: 'https://search.jobs.barclays' },
  { name: 'Morgan Stanley', careersUrl: 'https://www.morganstanley.com/people-opportunities' },
  { name: 'Cummins Inc', careersUrl: 'https://www.cummins.com/careers' },
  { name: 'Virtusa Corporation', careersUrl: 'https://www.virtusa.com/careers' },
  { name: 'U.S. Bank National Association', careersUrl: 'https://careers.usbank.com' },
  { name: 'GEICO', careersUrl: 'https://careers.geico.com' },
  { name: 'Randstad Digital LLC', careersUrl: 'https://www.randstaddigital.com/careers/' },
  { name: 'Optum Services Inc', careersUrl: 'https://careers.unitedhealthgroup.com' },
  { name: 'Kforce Inc', careersUrl: 'https://www.kforce.com/about/careers/' },
  { name: 'Wells Fargo Bank N.A.', careersUrl: 'https://www.wellsfargojobs.com' },
  { name: 'FedEx', careersUrl: 'https://careers.fedex.com' },
  { name: 'Elevance Health Inc', careersUrl: 'https://www.elevancehealth.com/careers' },
  { name: 'Bank of America N.A.', careersUrl: 'https://careers.bankofamerica.com' },
  { name: 'EXL Service', careersUrl: 'https://www.exlservice.com/careers' },
  { name: 'L&T Technology Services Ltd', careersUrl: 'https://www.ltts.com/careers' },
  { name: 'KPMG LLP', careersUrl: 'https://kpmg.com/us/en/careers.html' },
  { name: 'Cigna-Evernorth Services Inc', careersUrl: 'https://jobs.thecignagroup.com' },
  { name: 'Advanced Micro Devices Inc', careersUrl: 'https://careers.amd.com' },
  { name: 'T-Mobile USA Inc', careersUrl: 'https://www.t-mobile.com/careers' },
  { name: 'Charles Schwab and Company Inc', careersUrl: 'https://www.schwabjobs.com' },
  { name: 'Hexaware Technologies Inc', careersUrl: 'https://hexaware.com/careers/' },
  { name: 'Boston Consulting Group Inc', careersUrl: 'https://careers.bcg.com' },
  { name: 'Stanford University', careersUrl: 'https://careersearch.stanford.edu' },
  { name: 'UBS Business Solutions US LLC', careersUrl: 'https://www.ubs.com/global/en/careers.html' },
  { name: 'AT&T Services Inc', careersUrl: 'https://www.att.jobs' },
  { name: 'American Express', careersUrl: 'https://www.americanexpress.com/en-us/careers/' },
  { name: 'CitiusTech Inc', careersUrl: 'https://www.citiustech.com/careers' },
  { name: 'Hewlett Packard Enterprise Company', careersUrl: 'https://careers.hpe.com' },
  { name: 'Fiserv Solutions LLC', careersUrl: 'https://www.careers.fiserv.com' },
  { name: 'Goldman Sachs and Co LLC', careersUrl: 'https://www.goldmansachs.com/careers' },
  { name: 'American Airlines Inc', careersUrl: 'https://jobs.aa.com' },
  { name: 'Discover Financial Services', careersUrl: 'https://jobs.discover.com' },
  { name: 'University of Michigan', careersUrl: 'https://careers.umich.edu' },
  { name: 'ADP', careersUrl: 'https://jobs.adp.com' },
  { name: 'Applied Materials Inc', careersUrl: 'https://www.appliedmaterials.com/us/en/careers.html' },
  { name: 'Caterpillar Inc', careersUrl: 'https://careers.caterpillar.com' },
  { name: 'Synechron Inc', careersUrl: 'https://www.synechron.com/careers' },
]

const existing = JSON.parse(fs.readFileSync(configPath, 'utf8'))
const merged = [...existing, ...NEW_COMPANIES]
fs.writeFileSync(configPath, JSON.stringify(merged, null, 2) + '\n')

console.log(`Existing: ${existing.length}`)
console.log(`Added: ${NEW_COMPANIES.length}`)
console.log(`Total now: ${merged.length}`)
