/**
 * Incoming message classification (NG-91).
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { classifyIncoming } from '@/server/outreach/inbox';

const base = { fromEmail: 'anna@sala.pl', subject: 'Re: Pytanie', autoSubmitted: null, precedence: null, xAutoResponseSuppress: null, contentType: 'text/plain' };

describe('classifyIncoming', () => {
     it('tells replies, auto-replies, bounces and own copies apart', () => {
          assert.equal(classifyIncoming(base, 'seb@heywesele.pl'), 'reply');
          assert.equal(classifyIncoming({ ...base, autoSubmitted: 'no' }, 'seb@heywesele.pl'), 'reply');
          assert.equal(classifyIncoming({ ...base, autoSubmitted: 'auto-replied' }, 'seb@heywesele.pl'), 'auto_reply');
          assert.equal(classifyIncoming({ ...base, precedence: 'auto_reply' }, 'seb@heywesele.pl'), 'auto_reply');
          assert.equal(classifyIncoming({ ...base, xAutoResponseSuppress: 'All' }, 'seb@heywesele.pl'), 'auto_reply');
          assert.equal(classifyIncoming({ ...base, subject: 'Odpowiedź automatyczna: Pytanie' }, 'seb@heywesele.pl'), 'auto_reply');
          assert.equal(classifyIncoming({ ...base, subject: 'Out of Office: Pytanie' }, 'seb@heywesele.pl'), 'auto_reply');
          assert.equal(classifyIncoming({ ...base, fromEmail: 'mailer-daemon@googlemail.com' }, 'seb@heywesele.pl'), 'bounce');
          assert.equal(classifyIncoming({ ...base, fromEmail: 'x@y.pl', contentType: 'multipart/report; report-type=delivery-status' }, 'seb@heywesele.pl'), 'bounce');
          assert.equal(classifyIncoming({ ...base, fromEmail: 'SEB@heywesele.pl' }, 'seb@heywesele.pl'), 'own');
          assert.equal(classifyIncoming({ ...base, fromEmail: 'kontakt@heywesele.pl' }, ['biuro@centrumautomatyki.com.pl', 'kontakt@heywesele.pl']), 'own');
     });
});
