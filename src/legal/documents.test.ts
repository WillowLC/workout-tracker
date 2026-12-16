import { describe, expect, it } from 'vitest';
import { LEGAL_DOC_IDS, legalDocuments } from './documents';

const text = (email: string) => JSON.stringify(legalDocuments(email));

describe('legal documents', () => {
  it('has a privacy policy, terms and a safety notice, none of them empty', () => {
    const docs = legalDocuments('');
    for (const id of LEGAL_DOC_IDS) {
      expect(docs[id].id).toBe(id);
      expect(docs[id].sections.length).toBeGreaterThan(2);
      for (const s of docs[id].sections) expect(s.body.length, `${id}: ${s.heading}`).toBeGreaterThan(0);
    }
  });

  it('points to Report a problem until a support address exists, then names it', () => {
    expect(text('')).toContain('Report a problem');
    expect(text('')).not.toContain('@');
    expect(text('help@example.org')).toContain('Email help@example.org');
  });

  it('privacy policy covers what a store reviewer and GDPR expect', () => {
    const p = JSON.stringify(legalDocuments('').privacy).toLowerCase();
    for (const topic of ['no analytics', 'health', 'export', 'error report', 'ip address', 'delete', 'children', 'data protection authority']) {
      expect(p, topic).toContain(topic);
    }
  });
});
