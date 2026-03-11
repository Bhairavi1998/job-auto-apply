'use strict';

/**
 * form-filler.js — Smart universal form-filling engine
 *
 * Fills form fields on any ATS portal using a multi-tier strategy:
 *   1. ATS-specific selectors (from ats-detect.js)
 *   2. Universal fallback selectors (aria-label, name, placeholder, autocomplete)
 *   3. Label-text-based heuristic matching (page.evaluate scan)
 *   4. Answer bank pattern matching for screening questions
 *   5. Synonym/alias matching for dropdown values (from synonyms.js)
 */

const fs = require('fs');
const path = require('path');
const { fuzzySelectOption, normalize } = require('./synonyms');

// ── Timing helpers ────────────────────────────────────────────────────────────

function delay(min = 300, max = 800) {
  const ms = Math.floor(Math.random() * (max - min) + min);
  return new Promise(r => setTimeout(r, ms));
}

// ── Get the correct frame (handle iframes) ────────────────────────────────────

async function getFrame(page, atsInfo) {
  if (!atsInfo.usesIframe) return page;
  try {
    const frame = page.frameLocator(atsInfo.iframeSelector);
    // Test if we can find anything inside
    const count = await frame.locator('input, select, textarea, button').count();
    if (count > 0) return frame;
  } catch (_) {}
  return page;
}

// ── Try a list of selectors and return the first visible+editable match ───────

async function findField(ctx, selectors) {
  for (const sel of selectors) {
    try {
      // XPath selectors start with //
      const loc = sel.startsWith('//') ? ctx.locator(`xpath=${sel}`) : ctx.locator(sel);
      const count = await loc.count();
      if (count === 0) continue;

      const el = loc.first();
      const visible = await el.isVisible().catch(() => false);
      if (!visible) continue;

      return el;
    } catch (_) {}
  }
  return null;
}

// ── Fill a text field with human-like behavior ────────────────────────────────

async function fillText(el, value) {
  if (!el || !value) return false;
  try {
    const editable = await el.isEditable().catch(() => false);
    if (!editable) return false;

    await el.click().catch(() => {});
    await delay(50, 120);

    // Clear existing value
    await el.fill('').catch(() => {});
    await delay(50, 100);
    await el.fill(String(value));
    await delay(80, 180);
    return true;
  } catch (_) {
    return false;
  }
}

// ── Select from a native <select> dropdown with fuzzy matching ────────────────

async function fillNativeSelect(el, targetValue, category) {
  if (!el || !targetValue) return false;
  try {
    // Get all option texts
    const options = await el.evaluate(select => {
      return Array.from(select.options).map(o => ({
        value: o.value,
        text: o.textContent.trim()
      }));
    });

    const optionTexts = options.map(o => o.text);
    const match = fuzzySelectOption(optionTexts, targetValue, category);

    if (match) {
      const opt = options[match.index];
      // Try by value first, then by label
      await el.selectOption({ value: opt.value }).catch(async () => {
        await el.selectOption({ label: opt.text }).catch(() => {});
      });
      await delay(100, 200);
      return true;
    }
    return false;
  } catch (_) {
    return false;
  }
}

// ── Handle custom dropdowns (Workday aria-haspopup="listbox") ─────────────────

async function fillCustomDropdown(ctx, buttonEl, targetValue, category) {
  if (!buttonEl || !targetValue) return false;
  try {
    // Click to open the dropdown
    await buttonEl.click();
    await delay(300, 600);

    // Try typing to filter
    const searchInput = ctx.locator('input:visible').first();
    const inputCount = await searchInput.count();
    if (inputCount > 0 && await searchInput.isEditable().catch(() => false)) {
      await searchInput.fill(targetValue);
      await delay(300, 500);
    }

    // Look for options in the listbox
    const listbox = ctx.locator('[role="listbox"], [role="option"], [role="menuitem"]');
    const optionCount = await listbox.count();

    if (optionCount > 0) {
      // Collect all option texts
      const optTexts = [];
      for (let i = 0; i < Math.min(optionCount, 50); i++) {
        const text = await listbox.nth(i).innerText().catch(() => '');
        optTexts.push(text.trim());
      }

      const match = fuzzySelectOption(optTexts, targetValue, category);
      if (match) {
        await listbox.nth(match.index).click();
        await delay(100, 200);
        return true;
      }
    }

    // Try clicking first visible option that matches
    const allOptions = ctx.locator('[role="option"]:visible, [role="listbox"] div:visible, .dropdown-option:visible');
    const count2 = await allOptions.count();
    for (let i = 0; i < Math.min(count2, 30); i++) {
      const text = await allOptions.nth(i).innerText().catch(() => '');
      const norm1 = normalize(text);
      const norm2 = normalize(targetValue);
      if (norm1.includes(norm2) || norm2.includes(norm1)) {
        await allOptions.nth(i).click();
        await delay(100, 200);
        return true;
      }
    }

    // Close dropdown if nothing matched (press Escape)
    await ctx.locator('body').press('Escape').catch(() => {});
    return false;
  } catch (_) {
    return false;
  }
}

// ── Fill a dropdown (auto-detects native vs custom) ───────────────────────────

async function fillDropdown(ctx, el, targetValue, category, atsInfo) {
  if (!el || !targetValue) return false;

  const tagName = await el.evaluate(e => e.tagName.toLowerCase()).catch(() => '');

  if (tagName === 'select') {
    return fillNativeSelect(el, targetValue, category);
  }

  if (tagName === 'button' || atsInfo.dropdownType === 'aria-listbox') {
    return fillCustomDropdown(ctx, el, targetValue, category);
  }

  // Might be an input acting as a combobox/autocomplete
  const role = await el.getAttribute('role').catch(() => '');
  const ariaHas = await el.getAttribute('aria-haspopup').catch(() => '');
  if (role === 'combobox' || ariaHas) {
    return fillCustomDropdown(ctx, el, targetValue, category);
  }

  // Fallback: try filling as text
  return fillText(el, targetValue);
}

// ── Upload a file ─────────────────────────────────────────────────────────────

async function uploadFile(ctx, selectors, filePath) {
  if (!filePath || !fs.existsSync(filePath)) return false;

  for (const sel of selectors) {
    try {
      const el = ctx.locator(sel).first();
      if (await el.count() === 0) continue;
      await el.setInputFiles(filePath);
      await delay(800, 1500);
      return true;
    } catch (_) {}
  }
  return false;
}

// ── Answer a yes/no question (radio buttons or select) ────────────────────────

async function answerYesNoInScope(ctx, scopeEl, answer) {
  const normAnswer = normalize(answer);
  const isYes = ['yes', 'y', 'true', '1'].includes(normAnswer);

  // Try radio buttons
  const radios = scopeEl.locator('input[type="radio"]');
  const radioCount = await radios.count();
  for (let i = 0; i < radioCount; i++) {
    const radio = radios.nth(i);
    const visible = await radio.isVisible().catch(() => false);
    if (!visible) continue;

    const value = normalize(await radio.getAttribute('value').catch(() => ''));
    // Get label text
    const id = await radio.getAttribute('id').catch(() => '');
    let labelText = '';
    if (id) {
      const label = scopeEl.locator(`label[for="${id}"]`);
      if (await label.count() > 0) labelText = normalize(await label.innerText().catch(() => ''));
    }
    if (!labelText) {
      const parent = radio.locator('xpath=..');
      labelText = normalize(await parent.innerText().catch(() => ''));
    }

    const yesMatch = isYes && (['yes', 'y', 'true', '1'].includes(value) || /\byes\b/.test(labelText) || /\btrue\b/.test(labelText));
    const noMatch = !isYes && (['no', 'n', 'false', '0'].includes(value) || /\bno\b/.test(labelText) || /\bfalse\b/.test(labelText));

    if (yesMatch || noMatch) {
      await radio.check({ force: true }).catch(() => radio.click().catch(() => {}));
      await delay(80, 160);
      return true;
    }
  }

  // Try select dropdowns
  const selects = scopeEl.locator('select');
  const selectCount = await selects.count();
  for (let i = 0; i < selectCount; i++) {
    const sel = selects.nth(i);
    const visible = await sel.isVisible().catch(() => false);
    if (!visible) continue;
    const filled = await fillNativeSelect(sel, answer, 'yesno');
    if (filled) return true;
  }

  return false;
}

// ── Match a question against the answer bank ──────────────────────────────────

function matchAnswerBank(questionText, answerBank) {
  if (!questionText || !answerBank || !answerBank.questions) return null;

  const normQ = normalize(questionText);
  if (!normQ || normQ.length < 5) return null;

  // Sort by priority (knockout first)
  const sorted = [...answerBank.questions].sort((a, b) => (a.priority || 99) - (b.priority || 99));

  for (const entry of sorted) {
    if (!entry.patterns || !entry.patterns.length) continue;
    if (entry.type === 'skip') continue;

    for (const pattern of entry.patterns) {
      try {
        const re = new RegExp(pattern, 'i');
        if (re.test(normQ)) return entry;
      } catch (_) {}
    }
  }

  return null;
}

// ── Scan and fill all visible fields on the current page ──────────────────────

/**
 * Master form-fill function. Scans the page, classifies fields, and fills them.
 *
 * @param {Page|FrameLocator} ctx — Playwright page or frame context
 * @param {object} profile — Full profile from config/profile.json
 * @param {object} answerBank — Loaded answers.json
 * @param {object} atsInfo — ATS detection result from ats-detect.js
 * @returns {{ filledFields: string[], unfilledQuestions: string[], resumeUploaded: boolean }}
 */
async function fillPage(ctx, profile, answerBank, atsInfo) {
  const filledFields = [];
  const unfilledQuestions = [];
  const p = profile.personal;

  // ── 1. Fill standard profile fields ─────────────────────────────────────────

  const fieldMappings = [
    { field: 'firstName', value: p.firstName, category: 'generic' },
    { field: 'lastName', value: p.lastName, category: 'generic' },
    { field: 'fullName', value: p.fullName, category: 'generic' },
    { field: 'email', value: p.email, category: 'generic' },
    { field: 'phone', value: p.phone, category: 'generic' },
    { field: 'linkedinUrl', value: p.linkedinUrl, category: 'generic' },
    { field: 'websiteUrl', value: p.websiteUrl, category: 'generic' },
    { field: 'city', value: p.address.city, category: 'generic' },
    { field: 'zip', value: p.address.zip, category: 'generic' }
  ];

  for (const { field, value, category } of fieldMappings) {
    if (!value) continue;
    const selectors = atsInfo.selectors[field] || [];
    if (selectors.length === 0) continue;

    const el = await findField(ctx, selectors);
    if (!el) continue;

    // Check if already filled
    const currentVal = await el.inputValue().catch(() => '');
    if (currentVal && currentVal.trim().length > 0) continue;

    const filled = await fillText(el, value);
    if (filled) filledFields.push(field);
  }

  // ── 2. Fill dropdown fields (state, country) ───────────────────────────────

  const dropdownMappings = [
    { field: 'state', value: p.address.state, category: 'state' },
    { field: 'country', value: p.address.country, category: 'country' }
  ];

  for (const { field, value, category } of dropdownMappings) {
    if (!value) continue;
    const selectors = atsInfo.selectors[field] || [];
    if (selectors.length === 0) continue;

    const el = await findField(ctx, selectors);
    if (!el) continue;

    const filled = await fillDropdown(ctx, el, value, category, atsInfo);
    if (filled) filledFields.push(field);
  }

  // ── 3. Upload resume ───────────────────────────────────────────────────────

  let resumeUploaded = false;
  const resumePath = profile.resume?.basePath;
  if (resumePath) {
    const uploaded = await uploadFile(ctx, atsInfo.selectors.resumeUpload || [], resumePath);
    if (uploaded) {
      filledFields.push('resume');
      resumeUploaded = true;
    }
  }

  // ── 4. Scan for screening questions and auto-answer ────────────────────────

  try {
    const questionGroups = await scanQuestionGroups(ctx);

    for (const group of questionGroups) {
      const match = matchAnswerBank(group.questionText, answerBank);

      if (match) {
        let filled = false;

        if (match.type === 'select' || match.type === 'radio') {
          // Try radio buttons or select in the group scope
          if (group.scopeLocator) {
            filled = await answerYesNoInScope(ctx, group.scopeLocator, match.answer);
          }
          // Also try dropdown in scope
          if (!filled && group.selectLocator) {
            filled = await fillDropdown(ctx, group.selectLocator, match.answer, 'yesno', atsInfo);
          }
          // Fallback to text input in scope
          if (!filled && group.inputLocator) {
            filled = await fillText(group.inputLocator, match.answer);
          }
        } else if (match.type === 'text') {
          if (group.textareaLocator) {
            filled = await fillText(group.textareaLocator, match.answerLong || match.answer);
          } else if (group.inputLocator) {
            filled = await fillText(group.inputLocator, match.answer);
          }
        } else if (match.type === 'checkbox') {
          if (group.checkboxLocator) {
            await group.checkboxLocator.check({ force: true }).catch(() => {});
            filled = true;
          }
        }

        if (filled) {
          filledFields.push(match.id);
        }
      } else if (group.isRequired) {
        // Unknown required question → needs user input
        unfilledQuestions.push(group.questionText);
      }
    }
  } catch (_) {
    // Question scanning failed — not critical
  }

  // ── 5. Handle checkboxes for terms/consent/agreements ──────────────────────

  try {
    await checkConsentBoxes(ctx);
  } catch (_) {}

  return { filledFields, unfilledQuestions, resumeUploaded };
}

// ── Scan the page for question groups (label + input pairs) ───────────────────

async function scanQuestionGroups(ctx) {
  const groups = [];

  try {
    // Strategy: Use page.evaluate to find all question containers
    const questionData = await ctx.evaluate(() => {
      const norm = v => String(v || '').replace(/\s+/g, ' ').trim();
      const isVisible = el => !!el && (el.offsetParent !== null || el.getClientRects().length > 0);

      const results = [];
      const seen = new Set();

      // Find question scopes: fieldsets, form groups, labeled sections
      const scopeSelectors = [
        'fieldset',
        '[role="group"]',
        '.form-group', '.form-field', '.field-group', '.question', '.question-group',
        '[class*="question"]', '[class*="field-row"]', '[class*="form-row"]',
        '[data-automation-id*="question"]', '[data-automation-id*="formField"]',
        'li:has(label)', 'div:has(> label):has(input, select, textarea)'
      ];

      const scopes = [];
      for (const sel of scopeSelectors) {
        try {
          document.querySelectorAll(sel).forEach(el => {
            if (!seen.has(el) && isVisible(el)) {
              seen.add(el);
              scopes.push(el);
            }
          });
        } catch (_) {}
      }

      for (const scope of scopes) {
        // Extract question text from label, legend, or text content
        let qText = '';
        const legend = scope.querySelector('legend');
        const label = scope.querySelector('label');
        if (legend) qText = norm(legend.textContent);
        else if (label) qText = norm(label.textContent);
        else qText = norm(scope.textContent);

        // Truncate long texts
        if (qText.length > 500) qText = qText.substring(0, 500);
        if (qText.length < 5) continue;

        // Find the input element(s) within scope
        const hasInput = !!scope.querySelector('input:not([type="hidden"]):not([type="submit"]):not([type="button"])');
        const hasTextarea = !!scope.querySelector('textarea');
        const hasSelect = !!scope.querySelector('select');
        const hasRadio = !!scope.querySelector('input[type="radio"]');
        const hasCheckbox = !!scope.querySelector('input[type="checkbox"]');
        const isRequired = !!scope.querySelector('[required]') || qText.includes('*');

        // Check if already filled
        const inputs = scope.querySelectorAll('input:not([type="hidden"]):not([type="submit"]):not([type="button"]):not([type="radio"]):not([type="checkbox"])');
        const isEmpty = Array.from(inputs).some(i => isVisible(i) && !i.value.trim());

        // Only include if there's an unfilled input
        if (hasInput || hasTextarea || hasSelect || hasRadio || hasCheckbox) {
          // Generate a unique scope identifier
          const scopeId = `scope_${results.length}`;
          scope.setAttribute('data-autofill-scope', scopeId);

          results.push({
            scopeId,
            questionText: qText,
            hasInput,
            hasTextarea,
            hasSelect,
            hasRadio,
            hasCheckbox,
            isRequired,
            isEmpty
          });
        }
      }

      return results;
    });

    // Now convert to locator-based objects
    for (const q of questionData) {
      const scopeLocator = ctx.locator(`[data-autofill-scope="${q.scopeId}"]`);
      const count = await scopeLocator.count();
      if (count === 0) continue;

      groups.push({
        questionText: q.questionText,
        isRequired: q.isRequired,
        scopeLocator,
        inputLocator: q.hasInput ? scopeLocator.locator('input:not([type="hidden"]):not([type="submit"]):not([type="radio"]):not([type="checkbox"]):visible').first() : null,
        textareaLocator: q.hasTextarea ? scopeLocator.locator('textarea:visible').first() : null,
        selectLocator: q.hasSelect ? scopeLocator.locator('select:visible').first() : null,
        checkboxLocator: q.hasCheckbox ? scopeLocator.locator('input[type="checkbox"]:visible').first() : null
      });
    }
  } catch (_) {
    // Scanning failed
  }

  return groups;
}

// ── Auto-check consent/terms checkboxes ───────────────────────────────────────

async function checkConsentBoxes(ctx) {
  try {
    const checked = await ctx.evaluate(() => {
      const norm = v => String(v || '').replace(/\s+/g, ' ').trim().toLowerCase();
      const isVisible = el => !!el && (el.offsetParent !== null || el.getClientRects().length > 0);

      const consentPatterns = [
        /i (agree|accept|acknowledge|certif|consent|confirm)/,
        /terms (and|&) condition/,
        /privacy policy/,
        /data (processing|retention|consent)/,
        /have read/,
        /attest.*accurate/,
        /information.*true/
      ];

      let count = 0;
      document.querySelectorAll('input[type="checkbox"]').forEach(cb => {
        if (!isVisible(cb) || cb.checked || cb.disabled) return;
        // Find nearby label text
        const id = cb.getAttribute('id');
        let labelText = '';
        if (id) {
          try {
            const lbl = document.querySelector(`label[for="${id}"]`);
            if (lbl) labelText = norm(lbl.textContent);
          } catch (_) {}
        }
        if (!labelText) {
          const parent = cb.closest('label, .checkbox, .form-check, div');
          if (parent) labelText = norm(parent.textContent);
        }
        if (consentPatterns.some(p => p.test(labelText))) {
          cb.click();
          count++;
        }
      });

      return count;
    });

    if (checked > 0) await delay(100, 200);
    return checked;
  } catch (_) {
    return 0;
  }
}

// ── Fill work history ─────────────────────────────────────────────────────────

async function fillWorkHistory(ctx, profile, atsInfo) {
  const filled = [];

  // Try to detect work history section
  const workSectionSelectors = [
    '[data-automation-id*="workExperience"]',
    'section:has-text("Work Experience")',
    'fieldset:has-text("Work Experience")',
    '[class*="work-experience"]',
    '[class*="employment"]',
    'h2:has-text("Work Experience")',
    'h3:has-text("Work Experience")'
  ];

  let hasSection = false;
  for (const sel of workSectionSelectors) {
    try {
      const count = await ctx.locator(sel).count();
      if (count > 0) { hasSection = true; break; }
    } catch (_) {}
  }

  if (!hasSection) return filled;

  const workEntries = profile.workHistory || [];
  for (let i = 0; i < workEntries.length; i++) {
    const entry = workEntries[i];

    // Try clicking "Add" button for subsequent entries
    if (i > 0) {
      const addBtns = atsInfo.selectors.addWorkExperience || [
        'button:has-text("Add Another")',
        'button:has-text("Add Work Experience")',
        'button:has-text("Add")',
        'button[aria-label*="Add"]'
      ];
      for (const sel of addBtns) {
        try {
          const btn = ctx.locator(sel).first();
          if (await btn.count() > 0 && await btn.isVisible().catch(() => false)) {
            await btn.click();
            await delay(400, 700);
            break;
          }
        } catch (_) {}
      }
    }

    // Fill the fields for this entry
    const titleSelectors = [
      `//text()[contains(.,"Work Experience")]/following::text()[contains(.,"Job Title")]/following::input[1]`,
      'input[name*="title" i]:visible', 'input[aria-label*="job title" i]:visible',
      'input[placeholder*="job title" i]:visible', 'input[name*="jobTitle" i]:visible'
    ];
    const companySelectors = [
      'input[name*="company" i]:visible', 'input[aria-label*="company" i]:visible',
      'input[placeholder*="company" i]:visible', 'input[name*="employer" i]:visible'
    ];
    const locationSelectors = [
      'input[name*="location" i][name*="work" i]:visible',
      'input[aria-label*="location" i]:visible',
      'input[placeholder*="location" i]:visible'
    ];
    const descSelectors = [
      'textarea[name*="description" i]:visible', 'textarea[name*="role" i]:visible',
      'textarea[aria-label*="description" i]:visible', 'textarea[placeholder*="description" i]:visible'
    ];

    const titleEl = await findField(ctx, titleSelectors);
    if (titleEl) {
      const empty = !(await titleEl.inputValue().catch(() => '')).trim();
      if (empty) await fillText(titleEl, entry.title);
    }

    const companyEl = await findField(ctx, companySelectors);
    if (companyEl) {
      const empty = !(await companyEl.inputValue().catch(() => '')).trim();
      if (empty) await fillText(companyEl, entry.company);
    }

    const locationEl = await findField(ctx, locationSelectors);
    if (locationEl) {
      const empty = !(await locationEl.inputValue().catch(() => '')).trim();
      if (empty) await fillText(locationEl, entry.location);
    }

    const descEl = await findField(ctx, descSelectors);
    if (descEl) {
      const empty = !(await descEl.inputValue().catch(() => '')).trim();
      if (empty) await fillText(descEl, entry.description);
    }

    filled.push(entry.title);
    await delay(200, 400);
  }

  return filled;
}

// ── Fill education ────────────────────────────────────────────────────────────

async function fillEducation(ctx, profile, atsInfo) {
  const filled = [];

  const eduSectionSelectors = [
    '[data-automation-id*="education"]',
    'section:has-text("Education")',
    'fieldset:has-text("Education")',
    '[class*="education"]',
    'h2:has-text("Education")',
    'h3:has-text("Education")'
  ];

  let hasSection = false;
  for (const sel of eduSectionSelectors) {
    try {
      const count = await ctx.locator(sel).count();
      if (count > 0) { hasSection = true; break; }
    } catch (_) {}
  }

  if (!hasSection) return filled;

  const eduEntries = profile.education || [];
  for (let i = 0; i < eduEntries.length; i++) {
    const entry = eduEntries[i];

    // Click "Add" for subsequent entries
    if (i > 0) {
      const addBtns = atsInfo.selectors.addEducation || [
        'button:has-text("Add Another")',
        'button:has-text("Add Education")',
        'button:has-text("Add")'
      ];
      for (const sel of addBtns) {
        try {
          const btn = ctx.locator(sel).first();
          if (await btn.count() > 0 && await btn.isVisible().catch(() => false)) {
            await btn.click();
            await delay(400, 700);
            break;
          }
        } catch (_) {}
      }
    }

    const schoolSelectors = [
      'input[name*="school" i]:visible', 'input[name*="university" i]:visible',
      'input[name*="institution" i]:visible', 'input[aria-label*="school" i]:visible',
      'input[placeholder*="school" i]:visible'
    ];
    const degreeSelectors = [
      'select[name*="degree" i]:visible', 'input[name*="degree" i]:visible',
      'select[aria-label*="degree" i]:visible', 'input[aria-label*="degree" i]:visible'
    ];
    const fieldSelectors = [
      'input[name*="field" i][name*="study" i]:visible',
      'input[name*="major" i]:visible', 'input[name*="discipline" i]:visible',
      'input[aria-label*="field of study" i]:visible', 'input[aria-label*="major" i]:visible'
    ];
    const gpaSelectors = [
      'input[name*="gpa" i]:visible', 'input[name*="grade" i]:visible',
      'input[aria-label*="gpa" i]:visible'
    ];

    const schoolEl = await findField(ctx, schoolSelectors);
    if (schoolEl) {
      const empty = !(await schoolEl.inputValue().catch(() => '')).trim();
      if (empty) await fillText(schoolEl, entry.school);
    }

    const degreeEl = await findField(ctx, degreeSelectors);
    if (degreeEl) {
      const tagName = await degreeEl.evaluate(e => e.tagName.toLowerCase()).catch(() => '');
      if (tagName === 'select') {
        await fillNativeSelect(degreeEl, entry.degree, 'degree');
      } else {
        const empty = !(await degreeEl.inputValue().catch(() => '')).trim();
        if (empty) await fillText(degreeEl, entry.degree);
      }
    }

    const fieldEl = await findField(ctx, fieldSelectors);
    if (fieldEl) {
      const empty = !(await fieldEl.inputValue().catch(() => '')).trim();
      if (empty) await fillText(fieldEl, entry.field);
    }

    const gpaEl = await findField(ctx, gpaSelectors);
    if (gpaEl) {
      const empty = !(await gpaEl.inputValue().catch(() => '')).trim();
      if (empty) await fillText(gpaEl, entry.gpa);
    }

    filled.push(entry.school);
    await delay(200, 400);
  }

  return filled;
}

// ── Detect page type ──────────────────────────────────────────────────────────

async function detectPageType(ctx, atsInfo) {
  const result = { hasSubmit: false, hasNext: false, hasSave: false };

  // Check for submit button
  for (const sel of (atsInfo.selectors.submitButton || [])) {
    try {
      const el = ctx.locator(sel).first();
      if (await el.count() > 0 && await el.isVisible().catch(() => false)) {
        result.hasSubmit = true;
        break;
      }
    } catch (_) {}
  }

  // Check for next/continue button
  for (const sel of (atsInfo.selectors.nextButton || [])) {
    try {
      const el = ctx.locator(sel).first();
      if (await el.count() > 0 && await el.isVisible().catch(() => false)) {
        result.hasNext = true;
        break;
      }
    } catch (_) {}
  }

  // Also check for save-type buttons
  const saveSels = [
    'button:has-text("Save and Continue")',
    'button:has-text("Save & Continue")',
    'button:has-text("Save")'
  ];
  for (const sel of saveSels) {
    try {
      const el = ctx.locator(sel).first();
      if (await el.count() > 0 && await el.isVisible().catch(() => false)) {
        result.hasSave = true;
        break;
      }
    } catch (_) {}
  }

  return result;
}

// ── Click next/continue button ────────────────────────────────────────────────

async function clickNext(ctx, atsInfo) {
  const selectors = [...(atsInfo.selectors.nextButton || [])];
  // Also add save buttons
  selectors.push(
    'button:has-text("Save and Continue")',
    'button:has-text("Save & Continue")'
  );

  for (const sel of selectors) {
    try {
      const el = ctx.locator(sel).first();
      if (await el.count() === 0) continue;
      if (!await el.isVisible().catch(() => false)) continue;
      if (await el.isDisabled().catch(() => true)) continue;

      await el.click({ timeout: 7000 });
      await delay(1000, 2000);
      return true;
    } catch (_) {}
  }

  return false;
}

// ── Detect registration page ──────────────────────────────────────────────────

async function isRegistrationPage(ctx) {
  try {
    return await ctx.evaluate(() => {
      const text = (document.body?.innerText || '').toLowerCase();
      const hasCreate = text.includes('create account') || text.includes('create an account') ||
                        text.includes('sign up') || text.includes('register') ||
                        text.includes('create your account') || text.includes('new user');
      const passwords = document.querySelectorAll('input[type="password"]:not([hidden])');
      const visiblePws = Array.from(passwords).filter(p => p.offsetParent !== null);
      return { isRegistration: hasCreate || visiblePws.length >= 1, hasPassword: visiblePws.length > 0 };
    });
  } catch (_) {
    return { isRegistration: false, hasPassword: false };
  }
}

// ── Fill registration form ────────────────────────────────────────────────────

async function fillRegistration(ctx, profile, atsInfo) {
  const p = profile.personal;
  const chalk = require('chalk');
  const filled = [];

  console.log(chalk.yellow('\n  Account creation detected — filling registration fields...'));

  // Fill name fields
  const firstNameEl = await findField(ctx, atsInfo.selectors.firstName || []);
  if (firstNameEl) { await fillText(firstNameEl, p.firstName); filled.push('firstName'); }

  const lastNameEl = await findField(ctx, atsInfo.selectors.lastName || []);
  if (lastNameEl) { await fillText(lastNameEl, p.lastName); filled.push('lastName'); }

  const fullNameEl = await findField(ctx, atsInfo.selectors.fullName || []);
  if (fullNameEl) { await fillText(fullNameEl, p.fullName); filled.push('fullName'); }

  // Fill email
  const emailEl = await findField(ctx, atsInfo.selectors.email || []);
  if (emailEl) { await fillText(emailEl, p.email); filled.push('email'); }

  // Fill password
  const passwordEl = await findField(ctx, atsInfo.selectors.password || []);
  if (passwordEl && p.password) {
    await fillText(passwordEl, p.password);
    filled.push('password');

    // Also fill confirm password if present
    const confirmSelectors = [
      'input[name*="confirm" i][type="password"]',
      'input[name*="verify" i][type="password"]',
      'input[aria-label*="confirm" i][type="password"]',
      'input[placeholder*="confirm" i]',
      'input[type="password"]:nth-of-type(2)'
    ];
    const confirmEl = await findField(ctx, confirmSelectors);
    if (confirmEl) {
      await fillText(confirmEl, p.password);
      filled.push('confirmPassword');
    }
  }

  // Try clicking create account button
  const createBtnSelectors = [
    'button:has-text("Create Account")',
    'button:has-text("Sign Up")',
    'button:has-text("Register")',
    'button:has-text("Continue")',
    'input[type="submit"][value*="Create" i]',
    'input[type="submit"][value*="Sign Up" i]',
    'input[type="submit"][value*="Register" i]',
    'button[type="submit"]'
  ];

  await delay(500, 800);

  for (const sel of createBtnSelectors) {
    try {
      const btn = ctx.locator(sel).first();
      if (await btn.count() > 0 && await btn.isVisible().catch(() => false)) {
        await btn.click({ timeout: 7000 });
        console.log(chalk.green('  Clicked account creation button'));
        filled.push('createAccount');
        await delay(2000, 3500);
        break;
      }
    } catch (_) {}
  }

  return filled;
}

// ── Page fingerprint (detect page transitions) ────────────────────────────────

async function getPageFingerprint(ctx) {
  try {
    return await ctx.evaluate(() => {
      const norm = v => String(v || '').replace(/\s+/g, ' ').trim().toLowerCase();
      const visible = el => !!el && (el.offsetParent !== null || el.getClientRects().length > 0);
      const ignoreTypes = new Set(['hidden', 'submit', 'button', 'image', 'reset', 'file']);

      const empties = Array.from(document.querySelectorAll('input, textarea, select'))
        .filter(el => {
          if (!visible(el) || el.disabled) return false;
          const type = norm(el.getAttribute('type'));
          if (ignoreTypes.has(type)) return false;
          return norm(el.value) === '';
        }).length;

      const controls = Array.from(document.querySelectorAll('button:not([disabled]), input[type="submit"]:not([disabled])'))
        .map(el => norm(el.textContent || el.value || ''))
        .filter(Boolean)
        .slice(0, 6)
        .join('|');

      return `${location.pathname}${location.search}|r:${empties}|c:${controls}`;
    });
  } catch (_) {
    return Date.now().toString();
  }
}

// ── Check for required unfilled fields ────────────────────────────────────────

async function hasRequiredUnfilled(ctx) {
  try {
    return await ctx.evaluate(() => {
      const required = Array.from(document.querySelectorAll(
        'input[required]:not([type="hidden"]):not([type="file"]):not([type="checkbox"]), textarea[required], select[required]'
      ));
      return required.some(el => {
        const visible = el.offsetParent !== null || el.getClientRects().length > 0;
        return visible && String(el.value || '').trim() === '';
      });
    });
  } catch (_) {
    return false;
  }
}

module.exports = {
  fillPage,
  fillWorkHistory,
  fillEducation,
  fillRegistration,
  isRegistrationPage,
  detectPageType,
  clickNext,
  getPageFingerprint,
  hasRequiredUnfilled,
  matchAnswerBank,
  findField,
  fillText,
  fillDropdown,
  getFrame,
  uploadFile,
  delay
};
