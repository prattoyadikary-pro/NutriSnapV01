import { Ionicons } from '@expo/vector-icons';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, TextInput, View } from 'react-native';

import { Button } from '@/components/Button';
import { ThemedText } from '@/components/ThemedText';
import { rememberChoice } from '@/lib/foodPick';
import {
  canFavourite,
  loadFavourites,
  loadRecentFoods,
  offProductToChoice,
  searchFoodDatabase,
  setFavourite,
  type FoodChoice,
} from '@/lib/foods';
import { OFF_ATTRIBUTION, OffError, searchOpenFoodFacts } from '@/lib/openFoodFacts';
import { useProfile } from '@/lib/profile';
import { useTheme } from '@/lib/useTheme';

/** Search the food database (and Open Food Facts for packaged foods), with recents and favourites. */
export default function SearchFoodScreen() {
  const { colors, spacing, radius, typography } = useTheme();
  const params = useLocalSearchParams<{ mode?: string; meal?: string; date?: string; returnTo?: string }>();
  const { profile } = useProfile();
  const country = profile?.countryCode ?? null;

  const [query, setQuery] = useState('');
  const [results, setResults] = useState<FoodChoice[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [packaged, setPackaged] = useState<FoodChoice[] | null>(null);
  const [packagedFor, setPackagedFor] = useState('');
  const [packagedLoading, setPackagedLoading] = useState(false);
  const [packagedError, setPackagedError] = useState<string | null>(null);

  const [recent, setRecent] = useState<FoodChoice[]>([]);
  const [favourites, setFavourites] = useState<FoodChoice[]>([]);
  const favKeys = new Set(favourites.map((f) => f.key));
  const searchId = useRef(0);

  useEffect(() => {
    loadRecentFoods().then(setRecent, () => {});
    loadFavourites().then(setFavourites, () => {});
  }, []);

  const searchPackaged = useCallback(async (q: string) => {
    const text = q.trim();
    if (text.length < 2) return;
    setPackagedLoading(true);
    setPackagedError(null);
    setPackagedFor(text);
    try {
      setPackaged((await searchOpenFoodFacts(text)).map(offProductToChoice));
    } catch (e) {
      setPackaged(null);
      setPackagedError(e instanceof OffError ? e.message : "Packaged food search isn't working right now.");
    } finally {
      setPackagedLoading(false);
    }
  }, []);

  function changeQuery(text: string) {
    setQuery(text);
    setPackaged(null);
    setPackagedError(null);
    const searchable = text.trim().length >= 2;
    setSearching(searchable);
    if (!searchable) {
      searchId.current++;
      setResults(null);
    }
  }

  // Database search while typing (debounced). Open Food Facts only on request: it is rate-limited.
  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) return;
    const id = ++searchId.current;
    const timer = setTimeout(async () => {
      try {
        const found = await searchFoodDatabase(q, country);
        if (id === searchId.current) {
          setResults(found);
          setError(null);
        }
      } catch (e) {
        if (id === searchId.current) setError(e instanceof Error ? e.message : 'Search failed.');
      } finally {
        if (id === searchId.current) setSearching(false);
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [query, country]);

  function open(choice: FoodChoice) {
    rememberChoice(choice);
    router.push({
      pathname: '/food/[key]',
      params: {
        key: choice.key,
        mode: params.mode ?? 'log',
        ...(params.meal ? { meal: params.meal } : {}),
        ...(params.date ? { date: params.date } : {}),
        ...(params.returnTo ? { returnTo: params.returnTo } : {}),
      },
    });
  }

  async function toggleFavourite(choice: FoodChoice) {
    const on = !favKeys.has(choice.key);
    // Update right away; undo if saving fails.
    setFavourites((f) => (on ? [choice, ...f] : f.filter((x) => x.key !== choice.key)));
    try {
      await setFavourite(choice, on);
    } catch {
      setFavourites((f) => (on ? f.filter((x) => x.key !== choice.key) : [choice, ...f]));
    }
  }

  const q = query.trim();
  const showingSearch = q.length >= 2;

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <Stack.Screen options={{ title: params.mode === 'pick' ? 'Add a missing food' : 'Search food' }} />
      <View style={{ padding: spacing.md, paddingBottom: spacing.xs }}>
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: spacing.xs,
            borderWidth: 2,
            borderColor: colors.border,
            borderRadius: radius.md,
            backgroundColor: colors.surface,
            paddingHorizontal: spacing.sm,
          }}>
          <Ionicons name="search" size={20} color={colors.textSubtle} />
          <TextInput
            value={query}
            onChangeText={changeQuery}
            placeholder="Search foods, e.g. dal, rice, egg"
            placeholderTextColor={colors.textSubtle}
            autoFocus
            autoCorrect={false}
            returnKeyType="search"
            onSubmitEditing={() => {
              if (results && results.length < 3) searchPackaged(query);
            }}
            accessibilityLabel="Search foods"
            style={[typography.body, { flex: 1, color: colors.text, paddingVertical: spacing.sm }]}
          />
          {searching ? <ActivityIndicator size="small" /> : null}
          {query ? (
            <Pressable accessibilityRole="button" accessibilityLabel="Clear search" hitSlop={10} onPress={() => changeQuery('')}>
              <Ionicons name="close-circle" size={20} color={colors.textSubtle} />
            </Pressable>
          ) : null}
        </View>
      </View>

      <ScrollView
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        contentContainerStyle={{ padding: spacing.md, paddingTop: spacing.xs, paddingBottom: spacing.xxl, gap: spacing.sm }}>
        {showingSearch ? (
          <>
            {error ? <ThemedText color="danger">{error}</ThemedText> : null}
            {results && results.length > 0 ? (
              <Section title="Foods">
                {results.map((c) => (
                  <FoodRow key={c.key} choice={c} onPress={() => open(c)} starred={favKeys.has(c.key)} onStar={() => toggleFavourite(c)} />
                ))}
              </Section>
            ) : null}
            {results && results.length === 0 && !searching ? (
              <ThemedText color="textMuted">No matches in our food database.</ThemedText>
            ) : null}

            <Section title="Packaged foods">
              {packagedLoading ? <ActivityIndicator /> : null}
              {packagedError ? <ThemedText color="danger">{packagedError}</ThemedText> : null}
              {packaged && packagedFor === q ? (
                packaged.length > 0 ? (
                  packaged.map((c) => (
                    <FoodRow key={c.key} choice={c} onPress={() => open(c)} starred={favKeys.has(c.key)} onStar={() => toggleFavourite(c)} />
                  ))
                ) : (
                  <ThemedText color="textMuted">No packaged foods found.</ThemedText>
                )
              ) : !packagedLoading ? (
                <Button
                  title={`Search packaged foods for “${q}”`}
                  icon="barcode-outline"
                  variant="secondary"
                  onPress={() => searchPackaged(q)}
                />
              ) : null}
              <ThemedText variant="caption" color="textSubtle">
                {OFF_ATTRIBUTION}
              </ThemedText>
            </Section>
          </>
        ) : (
          <>
            {favourites.length > 0 ? (
              <Section title="Favourites">
                {favourites.map((c) => (
                  <FoodRow key={c.key} choice={c} onPress={() => open(c)} starred onStar={() => toggleFavourite(c)} />
                ))}
              </Section>
            ) : null}
            <Section title="Recent">
              {recent.length > 0 ? (
                recent.map((c) => (
                  <FoodRow key={c.key} choice={c} onPress={() => open(c)} starred={favKeys.has(c.key)} onStar={() => toggleFavourite(c)} />
                ))
              ) : (
                <ThemedText color="textMuted">Foods you log will show up here.</ThemedText>
              )}
            </Section>
          </>
        )}
      </ScrollView>
    </View>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  const { spacing } = useTheme();
  return (
    <View style={{ gap: spacing.xs, marginTop: spacing.xs }}>
      <ThemedText variant="label" color="textMuted">
        {title}
      </ThemedText>
      {children}
    </View>
  );
}

function FoodRow({
  choice,
  onPress,
  starred,
  onStar,
}: {
  choice: FoodChoice;
  onPress: () => void;
  starred: boolean;
  onStar: () => void;
}) {
  const { colors, spacing, radius } = useTheme();
  const detail = [
    choice.brand,
    choice.localName,
    `${Math.round(choice.per100.calories)} kcal / 100 g`,
    choice.serving ? `1 ${choice.serving.unit} = ${choice.serving.size} g` : null,
  ]
    .filter(Boolean)
    .join(' · ');
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${choice.name}. ${detail}`}
      onPress={onPress}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: spacing.sm,
        padding: spacing.sm,
        borderRadius: radius.md,
        backgroundColor: colors.surface,
        opacity: pressed ? 0.7 : 1,
      })}>
      <View style={{ flex: 1 }}>
        <ThemedText variant="bodyStrong" numberOfLines={2}>
          {choice.name}
        </ThemedText>
        <ThemedText variant="caption" color="textMuted" numberOfLines={2}>
          {detail}
        </ThemedText>
        {choice.verified === false ? (
          <ThemedText variant="caption" color="textSubtle">
            Typical values (estimate)
          </ThemedText>
        ) : null}
      </View>
      {canFavourite(choice) ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={starred ? `Remove ${choice.name} from favourites` : `Add ${choice.name} to favourites`}
          hitSlop={10}
          onPress={onStar}>
          <Ionicons name={starred ? 'star' : 'star-outline'} size={22} color={starred ? colors.carbs : colors.textSubtle} />
        </Pressable>
      ) : null}
      <Ionicons name="chevron-forward" size={18} color={colors.textSubtle} />
    </Pressable>
  );
}
