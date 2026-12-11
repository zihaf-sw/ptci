/* Public-key-only, insert-only PTCI pilot storage. Access is enforced by Supabase RLS. */
(function (root) {
  'use strict';

  const endpoint = 'https://xjrthnthqbooszgybrfc.supabase.co';
  const publishableKey = 'sb_publishable_zar3AeXLghcgLW1MaLRQNg_H4y1pVqS';
  const consentVersion = 'ptci-pilot-2026-12-v1';

  async function insert(table, payload) {
    const response = await fetch(endpoint + '/rest/v1/' + table, {
      method: 'POST',
      headers: {
        apikey: publishableKey,
        Authorization: 'Bearer ' + publishableKey,
        'Content-Type': 'application/json',
        Prefer: 'return=minimal'
      },
      body: JSON.stringify(payload),
      mode: 'cors',
      credentials: 'omit'
    });
    if (response.ok) return;
    const error = new Error(response.status === 409 ? 'already-submitted' : 'submit-failed');
    error.status = response.status;
    throw error;
  }

  root.PTCI_PERSISTENCE = Object.freeze({
    consentVersion,
    async saveResponse(payload) {
      await insert('ptci_pilot_responses', payload);
    },
    async saveFeedback(payload) {
      await insert('ptci_pilot_feedback', payload);
    }
  });
})(window);
