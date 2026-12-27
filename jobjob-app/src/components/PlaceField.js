import React, { useEffect, useState } from 'react';
import { View, Text, StyleSheet } from 'react-native';
import api, { apiError } from '../api/client';
import Sheet from './Sheet';
import { Banner, SearchBox } from './UI';
import { PlaceRow, PlaceTrigger } from './PlaceRow';
import { colors } from '../theme';

/** Picks one UK town by typing part of its name. `value` is { id, label } or null. */
export default function PlaceField({ value, onChange }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [found, setFound] = useState(null);
  const [error, setError] = useState('');
  const term = text.trim();

  useEffect(() => {
    setError('');
    if (term.length < 2) {
      setFound(null);
      return undefined;
    }
    // Only the latest search may answer, so a slow early one cannot overwrite it.
    let latest = true;
    const timer = setTimeout(async () => {
      try {
        const { data } = await api.get('/places', { params: { q: term } });
        if (latest) setFound(data);
      } catch (err) {
        if (latest) setError(apiError(err, 'Could not search for towns.'));
      }
    }, 200);
    return () => {
      latest = false;
      clearTimeout(timer);
    };
  }, [term]);

  return (
    <>
      <PlaceTrigger
        label="Town or city"
        text={value?.label || 'Choose a town or city'}
        on={Boolean(value)}
        onPress={() => {
          setText('');
          setOpen(true);
        }}
      />
      <Sheet visible={open} title="Where is the role?" onClose={() => setOpen(false)}>
        <SearchBox value={text} onChangeText={setText} placeholder="Type a town or city" autoFocus />
        <Banner text={error} tone="danger" />
        <View style={styles.results}>
          {found?.map((p) => (
            <PlaceRow
              key={p.id}
              icon="location-outline"
              title={p.town}
              sub={p.area}
              on={p.id === value?.id}
              onPress={() => {
                onChange({ id: p.id, label: p.label });
                setOpen(false);
              }}
            />
          ))}
          {!found && !error && <Text style={styles.hint}>Any town or city in England, Scotland, Wales or Northern Ireland.</Text>}
          {found?.length === 0 && <Text style={styles.hint}>No match. Check the spelling, or choose the nearest town.</Text>}
        </View>
      </Sheet>
    </>
  );
}

const styles = StyleSheet.create({
  // Holds the sheet still while results come and go.
  results: { minHeight: 260 },
  hint: { fontSize: 14.5, lineHeight: 21, color: colors.muted, paddingHorizontal: 4 },
});
