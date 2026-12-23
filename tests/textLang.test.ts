import { test } from 'node:test';
import assert from 'node:assert/strict';
import { detectTextLang, textMismatch } from '../src/lib/textLang.ts';

test('detects each practice language, mistakes included', () => {
  assert.equal(detectTextLang('Yesterday I go to the office and my manager he dont like my report.'), 'en');
  assert.equal(detectTextLang("Hier je suis allé au bureau et mon chef n'a pas aimé le rapport."), 'fr');
  assert.equal(detectTextLang('Ayer yo fue a la oficina y mi jefe no le gustó el informe porque es largo.'), 'es');
  assert.equal(detectTextLang('Gestern ich bin ins Büro gegangen und mein Chef hat den Bericht nicht gemocht.'), 'de');
  assert.equal(detectTextLang('ذهبت أمس إلى المكتب ولم يعجب مديري التقرير الذي كتبته'), 'ar');
  assert.equal(detectTextLang('Вчера я ходил в офис, и моему начальнику не понравился отчёт.'), 'other');
});

test('says nothing when the text is short or unclear', () => {
  assert.equal(detectTextLang('Hello there'), null);
  assert.equal(detectTextLang('OK OK OK OK OK OK OK'), null);
  // Italian shares few of the marker words: not sure, so it is let through.
  assert.equal(detectTextLang('Ieri sono andato in ufficio con il mio capo.'), null);
});

test('a mismatch is only reported for a clear different language', () => {
  assert.equal(textMismatch('Yesterday I go to the office and my manager he dont like my report.', 'en'), null);
  assert.equal(textMismatch('Yesterday I go to the office and my manager he dont like my report.', 'fr'), 'en');
  assert.equal(textMismatch('Hello there', 'de'), null);
  assert.equal(textMismatch('ذهبت أمس إلى المكتب ولم يعجب مديري التقرير الذي كتبته', 'en'), 'ar');
  // Arabic typed in Latin letters is not called English.
  assert.equal(textMismatch('ana rohet el maktab embareh w el modir ma 3agabosh el taqrir', 'ar'), null);
});
