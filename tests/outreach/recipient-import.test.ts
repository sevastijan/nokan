/**
 * Pasted recipient list parsing.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { parseRecipients } from '@/app/components/Outreach/recipientImport';

describe('parseRecipients', () => {
     it('maps Polish headers and keeps extra columns as variables', () => {
          const out = parseRecipients('Firma\tEmail\tImię\tLink UTM\nSala A\ta@sala.pl\tAnna\thttps://x.pl/?utm=a\nSala B\tb@sala.pl\t\t');
          assert.deepEqual(out.errors, []);
          assert.deepEqual(out.variables, ['link_utm']);
          assert.deepEqual(out.rows[0], { company: 'Sala A', email: 'a@sala.pl', first_name: 'Anna', variables: { link_utm: 'https://x.pl/?utm=a' } });
          assert.deepEqual(out.rows[1], { company: 'Sala B', email: 'b@sala.pl', first_name: '' });
     });

     it('accepts semicolons and needs an e-mail column', () => {
          assert.equal(parseRecipients('company;email\nX;x@x.pl').rows[0].email, 'x@x.pl');
          assert.deepEqual(parseRecipients('company;name\nX;Y').errors, ['Brak kolumny "email"']);
          assert.equal(parseRecipients('email').errors.length, 1);
     });
});
