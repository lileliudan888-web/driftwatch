/**
 * Forge entry point. Both the Custom UI resolver and the Rovo MCP action
 * functions resolve through this module, so the handlers named in manifest.yml
 * stay in one place.
 */
export { handler } from './forge/resolvers';
export { findDrift, listDecisions, explainFinding, recordDecision } from './mcp/tools';
export { privacyPolicy } from './forge/privacy';
