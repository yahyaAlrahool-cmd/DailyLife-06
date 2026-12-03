import { useState } from 'react';
import { getRouteApi } from '@tanstack/react-router';
import { useMutation, useQueryClient, useSuspenseQuery } from '@tanstack/react-query';
import { toast } from 'sonner';
import { PageHeader } from '@/lib/app';
import { Button } from '@/components/ui/button';
import { wordsOptions, phrasesOptions } from '@/services/queries';
import { buildWordQueue, collectWordNote, ensureExample, isValidWordInput, normalizeWord } from '@/services/wordNotes';
import { EmptyRecords } from '@/components/data/QueryStates';
import { WordEntry } from './WordEntry';

type Tab = 'queue' | 'all' | 'practice' | 'known' | 'example';
const TABS: Array<[Tab, string]> = [['queue', 'Today’s queue'], ['all', 'All words'], ['practice', 'Needs practice'], ['example', 'Needs example'], ['known', 'Known']];

export function WordsManager() {
  const { user } = getRouteApi('/_authenticated').useRouteContext();
  const userId = user?.id ?? '';
  const qc = useQueryClient();
  const { data: words } = useSuspenseQuery(wordsOptions(userId));
  const { data: phrases } = useSuspenseQuery(phrasesOptions(userId));
  const [tab, setTab] = useState<Tab>('queue');
  const [query, setQuery] = useState('');
  const [word, setWord] = useState('');
  const [sentence, setSentence] = useState('');
  const add = useMutation({
    mutationFn: async () => { const result = await collectWordNote({ word, context: sentence, activity: 'manual' }); return { result, example: result.duplicate ? 'has_example' as const : await ensureExample(result) }; },
    onSuccess: async ({ result, example }) => {
      setWord(''); setSentence('');
      await Promise.all([qc.invalidateQueries({ queryKey: ['words'] }), qc.invalidateQueries({ queryKey: ['notes'] })]);
      if (result.known) toast.message('Already marked as known.'); else if (result.duplicate) toast.message('Already in your words.');
      else toast.success(example === 'needs_example' ? 'Added. It needs an example.' : 'Word added');
    },
    onError: () => toast.error('Your word wasn’t saved. Please try again.'),
  });
  const queueIds = new Map(buildWordQueue(words).map(i => [i.word.id, i.reason]));
  const q = query.trim().toLowerCase();
  const relatedFor = (id: string) => phrases.filter(p => p.target_word_id === id).map(p => p.phrase_text);
  const visible = words.filter(w => {
    if (!normalizeWord(w.word ?? '')) return false;
    if (tab === 'queue' && !queueIds.has(w.id)) return false;
    if (tab === 'practice' && w.learning_status !== 'needs_practice') return false;
    if (tab === 'known' && w.learning_status !== 'known') return false;
    if (tab === 'example' && w.example_phrase) return false;
    return !q || [w.word, w.context_text, w.example_phrase ?? ''].some(t => t.toLowerCase().includes(q));
  });
  return <>
    <PageHeader eyebrow="Vocabulary" title="Words" />
    <form className="mb-6 space-y-2" onSubmit={e => { e.preventDefault(); if (isValidWordInput(word)) add.mutate(); }}>
      <div className="flex gap-3"><input aria-label="New word" className="field min-w-0 flex-1" maxLength={200} value={word} onChange={e => setWord(e.target.value)} placeholder="Add a word or expression" /><Button disabled={add.isPending || !isValidWordInput(word)}>Add word</Button></div>
      <input aria-label="Sentence where you met it (optional)" className="field w-full" maxLength={500} value={sentence} onChange={e => setSentence(e.target.value)} placeholder="Sentence where you met it (optional)" />
    </form>
    <div role="tablist" aria-label="Word views" className="mb-4 flex flex-wrap gap-2">{TABS.map(([key, label]) => <Button key={key} role="tab" aria-selected={tab === key} variant={tab === key ? 'default' : 'secondary'} onClick={() => setTab(key)}>{label}</Button>)}</div>
    <input aria-label="Search words" type="search" className="field mb-2 w-full" value={query} onChange={e => setQuery(e.target.value)} placeholder="Search words, context or examples" />
    {!words.length && <EmptyRecords>No saved words yet.</EmptyRecords>}
    {!!words.length && !visible.length && <EmptyRecords>No words match this view.</EmptyRecords>}
    <div className="divide-y border-t">{visible.map(w => <WordEntry key={w.id} w={w} related={relatedFor(w.id)} {...(queueIds.has(w.id) ? { reason: queueIds.get(w.id) as 'today' | 'review' } : {})} />)}</div>
  </>;
}
