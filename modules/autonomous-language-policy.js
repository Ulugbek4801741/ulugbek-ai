"use strict";

// The opt-in bypasses only the generic knowledge-save gate for a narrow,
// language-pattern-only corpus. Internet research permission remains required.
// open-language-sources enforces source licensing, attribution, and pending-review
// status; imported text is never auto-approved as factual knowledge.
function shouldSyncOpenLanguageSources(capabilities, env = process.env) {
  const mayResearch = capabilities?.internet_research?.enabled === true;
  const maySaveKnowledge = capabilities?.knowledge_save?.enabled === true;
  const autonomousLanguageOptIn = env.ULUGBEK_AUTONOMOUS_LANGUAGE_LEARNING === "true";
  return mayResearch && (maySaveKnowledge || autonomousLanguageOptIn);
}

module.exports = { shouldSyncOpenLanguageSources };
