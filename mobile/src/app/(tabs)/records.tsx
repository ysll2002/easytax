import { useCallback, useMemo, useState } from 'react';
import { ActionSheetIOS, Alert, FlatList, Platform, Pressable, RefreshControl, Text, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { api, type BusinessRecord, type RecordCategory } from '@/lib/api';
import { Banner, Button, Loading, P } from '@/components/ui';
import { Chips } from '@/components/Chips';
import { CATEGORY_LABELS, currentYearQuarters, fmtDate, gbp, isoDate } from '@/lib/format';
import { colors, radius, space } from '@/lib/theme';

type Filter = 'all' | RecordCategory;
const FILTERS: { key: Filter; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'unreviewed', label: 'To sort' },
  { key: 'business_income', label: 'Income' },
  { key: 'business_expense', label: 'Expenses' },
  { key: 'personal', label: 'Personal' },
];
const SET_OPTIONS: RecordCategory[] = ['business_income', 'business_expense', 'personal', 'unreviewed'];

export default function Records() {
  const quarters = currentYearQuarters();
  const [qStart, setQStart] = useState(quarters.length ? isoDate(quarters[quarters.length - 1].periodStart) : '');
  const [filter, setFilter] = useState<Filter>('all');
  const [records, setRecords] = useState<BusinessRecord[] | null>(null);
  const [error, setError] = useState('');
  const [refreshing, setRefreshing] = useState(false);

  const q = quarters.find(x => isoDate(x.periodStart) === qStart);
  const load = useCallback(async () => {
    if (!q) { setRecords([]); return; }
    setError('');
    try {
      const r = await api<{ records: BusinessRecord[] }>('/records', { query: { start: isoDate(q.periodStart), end: isoDate(q.periodEnd) } });
      setRecords(r.records.filter(x => (x.income_source ?? 'self-employment') === 'self-employment'));
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not load records.'); }
  }, [q?.periodStart.getTime()]); // eslint-disable-line react-hooks/exhaustive-deps

  useFocusEffect(useCallback(() => { void load(); }, [load]));

  const shown = useMemo(() => (records ?? []).filter(r => filter === 'all' || r.category === filter), [records, filter]);
  const toSort = (records ?? []).filter(r => r.category === 'unreviewed').length;

  async function setCategory(r: BusinessRecord, category: RecordCategory) {
    try {
      await api('/records', { method: 'PATCH', body: { ids: [r.id], category } });
      setRecords(rs => rs?.map(x => (x.id === r.id ? { ...x, category } : x)) ?? null);
    } catch (e) { Alert.alert('Could not change', e instanceof Error ? e.message : ''); }
  }

  async function remove(r: BusinessRecord) {
    try {
      await api('/records', { method: 'DELETE', body: { ids: [r.id] } });
      setRecords(rs => rs?.filter(x => x.id !== r.id) ?? null);
    } catch (e) { Alert.alert('Could not delete', e instanceof Error ? e.message : ''); }
  }

  function openActions(r: BusinessRecord) {
    if (r.locked) { Alert.alert('Already sent to HMRC', 'This record is in a quarter you have sent, so it can\'t be changed.'); return; }
    const labels = [...SET_OPTIONS.map(k => CATEGORY_LABELS[k]), 'Delete', 'Cancel'];
    const handle = (i: number) => {
      if (i < SET_OPTIONS.length) void setCategory(r, SET_OPTIONS[i]);
      else if (i === SET_OPTIONS.length) Alert.alert('Delete this record?', r.description, [{ text: 'Cancel', style: 'cancel' }, { text: 'Delete', style: 'destructive', onPress: () => void remove(r) }]);
    };
    if (Platform.OS === 'ios') {
      ActionSheetIOS.showActionSheetWithOptions({ title: r.description, options: labels, destructiveButtonIndex: SET_OPTIONS.length, cancelButtonIndex: labels.length - 1 }, handle);
    } else {
      Alert.alert(r.description, 'Mark this record as…', [
        ...SET_OPTIONS.map((k, i) => ({ text: CATEGORY_LABELS[k], onPress: () => handle(i) })),
        { text: 'Delete', style: 'destructive' as const, onPress: () => handle(SET_OPTIONS.length) },
      ], { cancelable: true });
    }
  }

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <FlatList
        data={shown}
        keyExtractor={r => r.id}
        contentContainerStyle={{ padding: space(4), paddingBottom: space(16) }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} />}
        ListHeaderComponent={
          <View>
            {quarters.length > 0 ? (
              <Chips options={quarters.map(x => ({ key: isoDate(x.periodStart), label: `${x.key} ${x.taxYear}` }))} value={qStart} onChange={setQStart} />
            ) : null}
            <Chips options={FILTERS} value={filter} onChange={setFilter} />
            {error ? <Banner tone="error">{error}</Banner> : null}
            {toSort > 0 ? <Banner>{toSort} record{toSort === 1 ? '' : 's'} to sort. Tap a record to mark it as business income, business expense or personal.</Banner> : null}
            <View style={{ flexDirection: 'row', gap: space(2), marginBottom: space(3) }}>
              <View style={{ flex: 1 }}><Button title="Add" variant="secondary" onPress={() => router.push('/record/new')} /></View>
              <View style={{ flex: 1 }}><Button title="Import CSV" variant="secondary" onPress={() => router.push('/import')} /></View>
            </View>
            {records === null ? <Loading /> : null}
            {records && shown.length === 0 ? <P muted>No records here yet.</P> : null}
          </View>
        }
        renderItem={({ item: r }) => (
          <Pressable accessibilityRole="button" accessibilityHint="Change category or delete" onPress={() => openActions(r)}
            style={{ backgroundColor: colors.card, borderRadius: radius.md, borderWidth: 1, borderColor: colors.line, padding: space(3.5), marginBottom: space(2), flexDirection: 'row', alignItems: 'center' }}>
            <View style={{ flex: 1, paddingRight: space(2) }}>
              <Text numberOfLines={1} style={{ fontSize: 15, fontWeight: '600', color: colors.ink }}>{r.description}</Text>
              <Text style={{ fontSize: 13, color: colors.muted, marginTop: 2 }}>
                {fmtDate(r.txn_date)} · {CATEGORY_LABELS[r.category]}{r.locked ? ' · sent' : ''}
              </Text>
            </View>
            <Text style={{ fontSize: 15, fontWeight: '700', color: r.amount >= 0 ? colors.green : colors.ink, fontVariant: ['tabular-nums'] }}>{gbp(r.amount)}</Text>
          </Pressable>
        )}
      />
    </View>
  );
}
