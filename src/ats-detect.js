'use strict';

/**
 * ats-detect.js — ATS (Applicant Tracking System) detection and per-ATS strategies
 *
 * Detects which ATS a company portal uses based on URL patterns,
 * and returns optimized selectors + strategies for form filling.
 */

// ── ATS URL Pattern Registry ──────────────────────────────────────────────────

const ATS_PATTERNS = [
  {
    name: 'workday',
    label: 'Workday',
    urlTests: [
      /myworkdayjobs\.com/i,
      /myworkday\.com/i,
      /\.wd\d\.myworkday/i,
      /workday\.com\/.*\/job/i
    ]
  },
  {
    name: 'greenhouse',
    label: 'Greenhouse',
    urlTests: [
      /boards\.greenhouse\.io/i,
      /job-boards\.greenhouse\.io/i,
      /greenhouse\.io/i
    ]
  },
  {
    name: 'lever',
    label: 'Lever',
    urlTests: [
      /jobs\.lever\.co/i,
      /lever\.co\/.*\/apply/i
    ]
  },
  {
    name: 'icims',
    label: 'iCIMS',
    urlTests: [
      /\.icims\.com/i,
      /careers-.*\.icims\.com/i,
      /jobs-.*\.icims\.com/i
    ]
  },
  {
    name: 'taleo',
    label: 'Taleo (Oracle)',
    urlTests: [
      /\.taleo\.net/i,
      /taleo\.oracle\.com/i,
      /tbe\.taleo\.net/i
    ]
  },
  {
    name: 'smartrecruiters',
    label: 'SmartRecruiters',
    urlTests: [
      /jobs\.smartrecruiters\.com/i,
      /careers\.smartrecruiters\.com/i,
      /smartrecruiters\.com/i
    ]
  },
  {
    name: 'bamboohr',
    label: 'BambooHR',
    urlTests: [
      /\.bamboohr\.com/i
    ]
  },
  {
    name: 'ashby',
    label: 'Ashby',
    urlTests: [
      /jobs\.ashbyhq\.com/i,
      /\.ashbyhq\.com/i
    ]
  },
  {
    name: 'jazzhr',
    label: 'JazzHR',
    urlTests: [
      /\.applytojob\.com/i,
      /\.jazz\.co/i,
      /\.jazzhr\.com/i
    ]
  },
  {
    name: 'paylocity',
    label: 'Paylocity',
    urlTests: [
      /recruiting\.paylocity\.com/i,
      /\.paylocity\.com\/recruiting/i
    ]
  },
  {
    name: 'paycom',
    label: 'Paycom',
    urlTests: [
      /paycomonline\.net/i,
      /\.paycom\.com/i
    ]
  },
  {
    name: 'ultipro',
    label: 'UltiPro / UKG',
    urlTests: [
      /recruiting\.ultipro\.com/i,
      /\.ultipro\.com/i,
      /ukg\.com/i
    ]
  },
  {
    name: 'successfactors',
    label: 'SAP SuccessFactors',
    urlTests: [
      /successfactors\.com/i,
      /jobs\.sap\.com/i
    ]
  }
];

// ── Per-ATS Selector Strategies ───────────────────────────────────────────────

const ATS_STRATEGIES = {
  workday: {
    dropdownType: 'aria-listbox',
    usesIframe: false,
    multiPage: true,
    selectors: {
      firstName: [
        '[data-automation-id="legalNameSection_firstName"]',
        '//text()[contains(.,"First Name")]/following::input[1]',
        'input[data-automation-id*="firstName"]'
      ],
      lastName: [
        '[data-automation-id="legalNameSection_lastName"]',
        '//text()[contains(.,"Last Name")]/following::input[1]',
        'input[data-automation-id*="lastName"]'
      ],
      email: [
        'input[data-automation-id="email"]',
        '//text()[contains(.,"Email")]/following::input[1]'
      ],
      phone: [
        '//text()[contains(.,"Phone Number")]/following::input[1]',
        'input[data-automation-id*="phone"]'
      ],
      addressLine1: [
        '//div[@data-automation-id="addressSection"]//text()[contains(.,"Address Line 1")]/following::input[1]'
      ],
      city: [
        '//div[@data-automation-id="addressSection"]//text()[contains(.,"City")]/following::input[1]'
      ],
      state: [
        '//div[@data-automation-id="addressSection"]//text()[contains(.,"State")]/following::button[@aria-haspopup="listbox"][1]'
      ],
      zip: [
        '//div[@data-automation-id="addressSection"]//text()[contains(.,"Postal Code")]/following::input[1]'
      ],
      country: [
        '//text()[contains(.,"Country")]/following::button[@aria-haspopup="listbox"][1]'
      ],
      resumeUpload: [
        '[data-automation-id="file-upload-input-ref"]',
        'input[type="file"]'
      ],
      nextButton: [
        'button:has-text("Save and Continue")',
        'button:has-text("Next")',
        'button:has-text("Continue")',
        '//button[contains(text(),"Save and Continue")]'
      ],
      submitButton: [
        'button:has-text("Submit")',
        '//button[contains(text(),"Submit")]'
      ],
      addWorkExperience: [
        'button[aria-label="Add Work Experience"]',
        'button[data-automation-id="Add"]'
      ],
      addEducation: [
        '//text()[contains(.,"Education")]/following::button[contains(text(),"Add")][1]'
      ],
      password: [
        'input[data-automation-id="password"]',
        'input[type="password"]'
      ],
      signIn: [
        'div[aria-label="Sign In"]',
        'button:has-text("Sign In")',
        'button:has-text("Create Account")'
      ]
    }
  },

  greenhouse: {
    dropdownType: 'native',
    usesIframe: false,
    multiPage: false,
    selectors: {
      firstName: ['input[name="first_name"]', '#first_name'],
      lastName: ['input[name="last_name"]', '#last_name'],
      email: ['input[name="email"]', '#email'],
      phone: ['input[name="phone"]', '#phone'],
      location: ['input[name="location"]', '#location'],
      resumeUpload: [
        'input[type="file"][name="resume"]',
        'input[type="file"]'
      ],
      coverLetter: [
        'input[type="file"][name="cover_letter"]',
        'textarea[name="cover_letter_text"]'
      ],
      nextButton: [],
      submitButton: [
        'input[type="submit"]',
        'button[type="submit"]',
        'button:has-text("Submit Application")'
      ],
      customQuestion: ['input[name^="question_"]', 'textarea[name^="question_"]', 'select[name^="question_"]']
    }
  },

  lever: {
    dropdownType: 'native',
    usesIframe: false,
    multiPage: false,
    selectors: {
      fullName: ['input[name="name"]'],
      email: ['input[name="email"]'],
      phone: ['input[name="phone"]'],
      currentCompany: ['input[name="org"]'],
      linkedinUrl: ['input[name="urls[LinkedIn]"]'],
      githubUrl: ['input[name="urls[GitHub]"]'],
      portfolioUrl: ['input[name="urls[Portfolio]"]'],
      websiteUrl: ['input[name="urls[Website]"]'],
      resumeUpload: ['input[name="resume"]', 'input[type="file"]'],
      comments: ['textarea[name="comments"]'],
      nextButton: [],
      submitButton: [
        'button[type="submit"]',
        '.postings-btn',
        'button:has-text("Submit Application")'
      ],
      customQuestion: ['input[name*="cards"]', 'textarea[name*="cards"]', 'select[name*="cards"]']
    }
  },

  icims: {
    dropdownType: 'native',
    usesIframe: false,
    multiPage: true,
    selectors: {
      firstName: ['input[aria-label="First Name"]', 'input[name*="firstName"]'],
      lastName: ['input[aria-label="Last Name"]', 'input[name*="lastName"]'],
      email: ['input[aria-label="Email"]', 'input[type="email"]'],
      phone: ['input[aria-label="Phone"]', 'input[type="tel"]'],
      resumeUpload: ['input[type="file"]'],
      nextButton: [
        'button:has-text("Next")',
        'button:has-text("Continue")'
      ],
      submitButton: [
        'button:has-text("Submit")',
        'button:has-text("Submit Application")'
      ]
    }
  },

  taleo: {
    dropdownType: 'native',
    usesIframe: true,
    iframeSelector: 'iframe[name="mainframe"], iframe[id*="main"]',
    multiPage: true,
    selectors: {
      firstName: [
        'input[id*="firstName"]',
        'label:has-text("First Name") + input'
      ],
      lastName: [
        'input[id*="lastName"]',
        'label:has-text("Last Name") + input'
      ],
      email: [
        'input[id*="email"]',
        'label:has-text("Email") + input'
      ],
      phone: [
        'input[id*="phone"]',
        'label:has-text("Phone") + input'
      ],
      resumeUpload: ['input[type="file"]'],
      nextButton: [
        'input[id*="next"]',
        'input[value="Next"]',
        'a:has-text("Next")'
      ],
      submitButton: [
        'input[id*="submit"]',
        'input[value="Submit"]',
        'button:has-text("Submit")'
      ]
    }
  },

  smartrecruiters: {
    dropdownType: 'native',
    usesIframe: false,
    multiPage: false,
    selectors: {
      firstName: ['input[name="firstName"]', 'input[aria-label="First name"]'],
      lastName: ['input[name="lastName"]', 'input[aria-label="Last name"]'],
      email: ['input[name="email"]', 'input[type="email"]'],
      phone: ['input[name="phoneNumber"]', 'input[type="tel"]'],
      resumeUpload: ['input[type="file"]'],
      nextButton: [],
      submitButton: [
        'button[type="submit"]:has-text("Apply")',
        'button:has-text("Submit")'
      ]
    }
  },

  bamboohr: {
    dropdownType: 'native',
    usesIframe: false,
    multiPage: false,
    selectors: {
      firstName: ['input[name="firstName"]', '#firstName'],
      lastName: ['input[name="lastName"]', '#lastName'],
      email: ['input[name="email"]', '#email', 'input[type="email"]'],
      phone: ['input[name="phone"]', '#phone'],
      address: ['input[name="streetAddress"]'],
      city: ['input[name="city"]'],
      state: ['select[name="state"]'],
      zip: ['input[name="zip"]'],
      resumeUpload: ['input[type="file"]'],
      coverLetter: ['textarea[name="coverLetter"]'],
      nextButton: [],
      submitButton: ['button[type="submit"]']
    }
  },

  ashby: {
    dropdownType: 'custom-button',
    usesIframe: false,
    multiPage: false,
    selectors: {
      firstName: ['.ashby-application-form-field-entry input[type="text"]:first-of-type'],
      email: ['.ashby-application-form-field-entry input[type="email"]'],
      phone: ['.ashby-application-form-field-entry input[type="tel"]'],
      resumeUpload: [
        '.ashby-application-form-field-entry input[type="file"]',
        '.ashby-application-form-autofill-input-drag-layer'
      ],
      nextButton: [],
      submitButton: ['.ashby-application-form-submit-button', 'button[type="submit"]']
    }
  },

  jazzhr: {
    dropdownType: 'native',
    usesIframe: true,
    iframeSelector: '#resumator-job-frame, iframe[name="resumator-job-frame"]',
    multiPage: false,
    selectors: {
      firstName: ['input[name="first_name"]', '#first_name'],
      lastName: ['input[name="last_name"]', '#last_name'],
      email: ['input[name="email"]', '#email'],
      phone: ['input[name="phone"]', '#phone'],
      address: ['input[name="address"]'],
      city: ['input[name="city"]'],
      state: ['select[name="state"]'],
      resumeUpload: ['input[type="file"]'],
      coverLetter: ['textarea[name="cover_letter"]'],
      nextButton: [],
      submitButton: ['button[type="submit"]', 'input[type="submit"]']
    }
  },

  paylocity: {
    dropdownType: 'native',
    usesIframe: false,
    multiPage: true,
    selectors: {
      firstName: ['input[aria-label="First Name"]'],
      lastName: ['input[aria-label="Last Name"]'],
      email: ['input[aria-label="Email"]', 'input[type="email"]'],
      phone: ['input[type="tel"]'],
      resumeUpload: ['input[type="file"]'],
      nextButton: ['button:has-text("Next")', 'button:has-text("Continue")'],
      submitButton: ['button:has-text("Submit")']
    }
  }
};

// ── Universal Fallback Selectors ──────────────────────────────────────────────

const UNIVERSAL_SELECTORS = {
  firstName: [
    'input[aria-label*="first" i][aria-label*="name" i]',
    'input[name="firstName"]', 'input[name="first_name"]', 'input[name="fname"]',
    'input[id*="first" i][id*="name" i]',
    'input[placeholder*="first name" i]',
    'input[autocomplete="given-name"]'
  ],
  lastName: [
    'input[aria-label*="last" i][aria-label*="name" i]',
    'input[name="lastName"]', 'input[name="last_name"]', 'input[name="lname"]',
    'input[id*="last" i][id*="name" i]',
    'input[placeholder*="last name" i]',
    'input[autocomplete="family-name"]'
  ],
  fullName: [
    'input[aria-label*="full" i][aria-label*="name" i]',
    'input[name="name"]', 'input[name="fullName"]', 'input[name="full_name"]',
    'input[placeholder*="full name" i]',
    'input[autocomplete="name"]'
  ],
  email: [
    'input[type="email"]',
    'input[aria-label*="email" i]',
    'input[name="email"]', 'input[name="emailAddress"]', 'input[name="email_address"]',
    'input[id*="email" i]',
    'input[placeholder*="email" i]',
    'input[autocomplete="email"]'
  ],
  phone: [
    'input[type="tel"]',
    'input[aria-label*="phone" i]',
    'input[name="phone"]', 'input[name="phoneNumber"]', 'input[name="phone_number"]',
    'input[id*="phone" i]',
    'input[placeholder*="phone" i]',
    'input[autocomplete="tel"]'
  ],
  linkedinUrl: [
    'input[aria-label*="linkedin" i]',
    'input[name*="linkedin" i]',
    'input[id*="linkedin" i]',
    'input[placeholder*="linkedin" i]'
  ],
  websiteUrl: [
    'input[aria-label*="website" i]',
    'input[aria-label*="portfolio" i]',
    'input[name*="website" i]', 'input[name*="portfolio" i]',
    'input[id*="website" i]', 'input[id*="portfolio" i]',
    'input[placeholder*="website" i]', 'input[placeholder*="portfolio" i]'
  ],
  city: [
    'input[aria-label*="city" i]',
    'input[name="city"]', 'input[name*="city" i]',
    'input[id*="city" i]',
    'input[placeholder*="city" i]',
    'input[autocomplete="address-level2"]'
  ],
  state: [
    'select[aria-label*="state" i]', 'select[name="state"]', 'select[name*="state" i]',
    'input[aria-label*="state" i]', 'input[name="state"]',
    'select[autocomplete="address-level1"]'
  ],
  zip: [
    'input[aria-label*="zip" i]', 'input[aria-label*="postal" i]',
    'input[name="zip"]', 'input[name="zipCode"]', 'input[name="postalCode"]', 'input[name*="zip" i]',
    'input[id*="zip" i]', 'input[id*="postal" i]',
    'input[placeholder*="zip" i]', 'input[placeholder*="postal" i]',
    'input[autocomplete="postal-code"]'
  ],
  country: [
    'select[aria-label*="country" i]', 'select[name="country"]', 'select[name*="country" i]',
    'input[aria-label*="country" i]', 'input[name="country"]',
    'select[autocomplete="country"]', 'select[autocomplete="country-name"]'
  ],
  resumeUpload: [
    'input[type="file"][accept*=".pdf"]',
    'input[type="file"][accept*=".doc"]',
    'input[type="file"][name*="resume" i]',
    'input[type="file"][aria-label*="resume" i]',
    'input[type="file"]'
  ],
  nextButton: [
    'button:has-text("Next")',
    'button:has-text("Continue")',
    'button:has-text("Save and Continue")',
    'button:has-text("Save & Continue")',
    'button:has-text("Proceed")',
    'button:has-text("Next Step")',
    'input[type="submit"][value*="Next" i]',
    'input[type="submit"][value*="Continue" i]',
    'button[data-testid*="next" i]',
    'button[aria-label*="next" i]',
    'button[aria-label*="continue" i]',
    'a:has-text("Next")',
    'a:has-text("Continue")'
  ],
  submitButton: [
    'button:has-text("Submit Application")',
    'button:has-text("Submit")',
    'button:has-text("Apply Now")',
    'button:has-text("Complete Application")',
    'button:has-text("Finish")',
    'input[type="submit"][value*="Submit" i]',
    'input[type="submit"][value*="Apply" i]',
    'button[data-testid*="submit" i]'
  ],
  password: [
    'input[type="password"]',
    'input[name="password"]',
    'input[id*="password" i]',
    'input[aria-label*="password" i]'
  ]
};

// ── Main detect function ──────────────────────────────────────────────────────

/**
 * Detect which ATS is being used and return strategy + selectors.
 *
 * @param {string} url — The current page URL
 * @returns {{ name: string, label: string, selectors: object, dropdownType: string, usesIframe: boolean, iframeSelector: string|null, multiPage: boolean }}
 */
function detectATS(url) {
  if (!url) return buildResult('unknown');

  const urlStr = String(url).toLowerCase();

  for (const ats of ATS_PATTERNS) {
    if (ats.urlTests.some(re => re.test(urlStr))) {
      return buildResult(ats.name);
    }
  }

  return buildResult('unknown');
}

function buildResult(name) {
  const strategy = ATS_STRATEGIES[name] || {};
  const atsPattern = ATS_PATTERNS.find(p => p.name === name);

  // Merge ATS-specific selectors with universal fallbacks
  const mergedSelectors = {};
  for (const [field, universalSels] of Object.entries(UNIVERSAL_SELECTORS)) {
    const atsSels = (strategy.selectors && strategy.selectors[field]) || [];
    // ATS-specific selectors first, then universal fallbacks
    mergedSelectors[field] = [...atsSels, ...universalSels.filter(s => !atsSels.includes(s))];
  }

  // Add any ATS-specific fields not in universal
  if (strategy.selectors) {
    for (const [field, sels] of Object.entries(strategy.selectors)) {
      if (!mergedSelectors[field]) {
        mergedSelectors[field] = sels;
      }
    }
  }

  return {
    name,
    label: atsPattern ? atsPattern.label : 'Unknown Portal',
    selectors: mergedSelectors,
    dropdownType: strategy.dropdownType || 'native',
    usesIframe: strategy.usesIframe || false,
    iframeSelector: strategy.iframeSelector || null,
    multiPage: strategy.multiPage !== undefined ? strategy.multiPage : true
  };
}

module.exports = { detectATS, ATS_PATTERNS, UNIVERSAL_SELECTORS };
