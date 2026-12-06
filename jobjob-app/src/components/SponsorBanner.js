import React, { useCallback, useEffect, useRef, useState } from 'react';
import { View, Text, Image, Pressable, Linking, StyleSheet } from 'react-native';
import api from '../api/client';
import { colors, radius, spacing } from '../theme';

const ROTATE_MS = 6000;

/**
 * Paid top-region banner. Renders nothing at all when no campaign is live,
 * so the feed closes up cleanly.
 */
export default function SponsorBanner({ audience = 'candidate' }) {
  const [ads, setAds] = useState([]);
  const [idx, setIdx] = useState(0);
  const [loading, setLoading] = useState(true);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    api
      .get('/ads/active', { params: { audience } })
      .then((res) => {
        if (!mounted.current) return;
        setAds(Array.isArray(res.data) ? res.data : []);
      })
      .catch(() => {})
      .finally(() => mounted.current && setLoading(false));

    return () => {
      mounted.current = false;
    };
  }, [audience]);

  useEffect(() => {
    if (ads.length <= 1) return undefined;
    const timer = setInterval(() => setIdx((p) => (p + 1) % ads.length), ROTATE_MS);
    return () => clearInterval(timer);
  }, [ads.length]);

  const onPress = useCallback(
    async (ad) => {
      api.post(`/ads/${ad.id}/click`).catch(() => {});
      const ok = await Linking.canOpenURL(ad.target_url).catch(() => false);
      if (ok) Linking.openURL(ad.target_url).catch(() => {});
    },
    []
  );

  // Nothing is reserved while the campaign list loads: an empty slot that
  // later collapses makes the whole feed jump.
  if (loading || !ads.length) return null;

  const ad = ads[Math.min(idx, ads.length - 1)];

  return (
    <Pressable
      style={styles.box}
      onPress={() => onPress(ad)}
      accessibilityRole="link"
      accessibilityLabel={`Sponsored by ${ad.sponsor_name}: ${ad.title}`}
    >
      <Image source={{ uri: ad.banner_image_url }} style={styles.img} resizeMode="cover" />
      <View style={styles.scrim} />
      <View style={styles.overlay}>
        <Text style={styles.badge}>SPONSORED • {ad.sponsor_name.toUpperCase()}</Text>
        <Text style={styles.title} numberOfLines={2}>
          {ad.title}
        </Text>
      </View>
      {ads.length > 1 && (
        <View style={styles.dots}>
          {ads.map((a, i) => (
            <View key={a.id} style={[styles.dot, i === idx && styles.dotOn]} />
          ))}
        </View>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  box: {
    height: 108,
    marginHorizontal: spacing.md,
    marginTop: spacing.md,
    borderRadius: radius.md,
    overflow: 'hidden',
    backgroundColor: colors.navySoft,
  },
  img: { width: '100%', height: '100%' },
  scrim: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(15,23,42,0.45)' },
  overlay: { position: 'absolute', bottom: spacing.sm, left: spacing.md, right: spacing.md },
  badge: { color: colors.gold, fontSize: 10, fontWeight: '800', letterSpacing: 0.8 },
  title: { color: '#FFFFFF', fontSize: 15, fontWeight: '700', marginTop: 2 },
  dots: { position: 'absolute', top: spacing.sm, right: spacing.md, flexDirection: 'row', gap: 4 },
  dot: { width: 5, height: 5, borderRadius: 3, backgroundColor: 'rgba(255,255,255,0.4)' },
  dotOn: { backgroundColor: colors.gold },
});
