// Phrases speech-to-text invents on silence are dropped; real speech that merely mentions such words is kept.
import { test } from 'node:test';
import assert from 'node:assert/strict';

test('phrases invented on silence are recognised', async () => {
  const { inventedOnSilence } = await import('../api/_lib/speech.js');
  for (const t of ['Subtitles by the Amara.org community', ' subtitles by the amara.org community.', 'Thank you for watching!', 'Thanks for watching.', 'Please subscribe to my channel', 'Sous-titres réalisés par la communauté d’Amara.org', 'Untertitel im Auftrag des ZDF, 2021', 'Subtítulos realizados por la comunidad de Amara.org', 'ترجمة نانسي قنقر', 'اشتركوا في القناة']) {
    assert.equal(inventedOnSilence(t), true, t);
  }
});

test('real answers are kept', async () => {
  const { inventedOnSilence } = await import('../api/_lib/speech.js');
  for (const t of ['I went to the office and watched a movie', 'Thank you for asking, I am fine', 'I want subtitles for my videos', 'I watch videos with subtitles to learn English', 'I like to subscribe to new podcasts every week', 'ذهبت إلى العمل اليوم', 'ترجمة هذه الجملة صعبة علي', '']) {
    assert.equal(inventedOnSilence(t), false, t);
  }
});
