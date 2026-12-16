import { Ionicons } from '@expo/vector-icons';
import { useMemo, useState } from 'react';
import { FlatList, Pressable, View } from 'react-native';

import { TextField } from '@/components/TextField';
import { ThemedText } from '@/components/ThemedText';
import { COUNTRIES, DEFAULT_COUNTRY_CODE, flagEmoji, type Country } from '@/constants/countries';
import { useTheme } from '@/lib/useTheme';

import type { StepProps } from './types';

/** Lower-case and strip accents so "turkiye" finds "Türkiye". */
function normalize(s: string): string {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

// Default country pinned first, then the rest alphabetically.
const ORDERED: Country[] = [
  ...COUNTRIES.filter((c) => c.code === DEFAULT_COUNTRY_CODE),
  ...COUNTRIES.filter((c) => c.code !== DEFAULT_COUNTRY_CODE),
];

export function CountryStep({ draft, update, error }: StepProps) {
  const { colors, spacing, radius } = useTheme();
  const [query, setQuery] = useState('');

  const results = useMemo(() => {
    const q = normalize(query.trim());
    if (!q) return ORDERED;
    return ORDERED.filter((c) => normalize(c.name).includes(q) || c.code.toLowerCase() === q);
  }, [query]);

  return (
    <View style={{ flex: 1, gap: spacing.sm }}>
      <TextField
        value={query}
        onChangeText={setQuery}
        placeholder="Search countries"
        autoCorrect={false}
        autoCapitalize="none"
        returnKeyType="search"
        clearButtonMode="while-editing"
        accessibilityLabel="Search countries"
      />
      {error ? (
        <ThemedText variant="caption" color="danger">
          {error}
        </ThemedText>
      ) : null}
      <FlatList
        data={results}
        keyExtractor={(c) => c.code}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        style={{ flex: 1 }}
        contentContainerStyle={{ paddingBottom: spacing.md }}
        initialNumToRender={20}
        ListEmptyComponent={
          <ThemedText color="textMuted" style={{ padding: spacing.md, textAlign: 'center' }}>
            No countries match “{query}”.
          </ThemedText>
        }
        renderItem={({ item }) => {
          const selected = item.code === draft.countryCode;
          return (
            <Pressable
              accessibilityRole="radio"
              accessibilityState={{ selected, checked: selected }}
              accessibilityLabel={item.name}
              onPress={() => update({ countryCode: item.code })}
              style={({ pressed }) => ({
                flexDirection: 'row',
                alignItems: 'center',
                gap: spacing.sm,
                paddingVertical: spacing.sm,
                paddingHorizontal: spacing.sm,
                borderRadius: radius.md,
                backgroundColor: selected ? colors.primarySoft : pressed ? colors.surfaceMuted : 'transparent',
              })}>
              <ThemedText style={{ fontSize: 24, lineHeight: 30 }}>{flagEmoji(item.code)}</ThemedText>
              <ThemedText variant={selected ? 'bodyStrong' : 'body'} style={{ flex: 1 }}>
                {item.name}
              </ThemedText>
              {selected ? <Ionicons name="checkmark-circle" size={22} color={colors.primary} /> : null}
            </Pressable>
          );
        }}
      />
    </View>
  );
}
