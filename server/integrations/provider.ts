export interface ProviderAccount { externalId: string; name: string; institution: string; balanceCents: number; currency: string }
export interface ProviderTransaction { externalId: string; date: string; description: string; amountCents: number }

export interface FinanceProvider {
  id: string;
  name: string;
  createConsent(institutionId: string): Promise<{ consentId: string; redirectUrl: string; expiresAt: string }>;
  revokeConsent(consentId: string): Promise<void>;
  consentStatus(consentId: string): Promise<'pending' | 'active' | 'expired' | 'revoked' | 'error'>;
  listAccounts(consentId: string): Promise<ProviderAccount[]>;
  listTransactions(consentId: string, accountExternalId: string, from: string, to: string): Promise<ProviderTransaction[]>;
}

export const providers: FinanceProvider[] = [];
