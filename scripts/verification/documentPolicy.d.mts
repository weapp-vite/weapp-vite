export function isRootPolicyDocument(file: unknown): boolean
export function isSkillOnlyFile(file: unknown): boolean
export function lightweightChanges(files: unknown): string[] | null
export const DOCUMENT_CONTRACTS: { agents: 'agents:check', skills: 'skills:check', changeset: 'check:publishable-workspace-changeset', seo: 'seo:quality:strict' }
export type DocumentContract = keyof typeof DOCUMENT_CONTRACTS
export function requiredDocumentContracts(files: string[]): DocumentContract[]
export function requiredLightweightContracts(files: string[]): DocumentContract[]
