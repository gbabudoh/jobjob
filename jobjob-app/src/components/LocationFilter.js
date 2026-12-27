import React, { useState } from 'react';
import { View } from 'react-native';
import api, { apiError } from '../api/client';
import Sheet from './Sheet';
import { Banner, Loading } from './UI';
import { PlaceRow, PlaceTrigger } from './PlaceRow';

const nameOf = (place) => {
  if (!place) return 'All of the UK';
  if (place.remote) return 'Remote';
  const { town, region, nation } = place;
  if (town && town !== region) return `${town}, ${region}`;
  return town || (region ? `All of ${region}` : `All of ${nation}`);
};

/**
 * Narrows roles by nation, then region or council area, then town. `value` is
 * null for everywhere, or the query for GET /api/jobs: { remote: 1 } or
 * { nation, region?, town? }.
 */
export default function LocationFilter({ value, onChange }) {
  const [open, setOpen] = useState(false);
  const [places, setPlaces] = useState(null);
  const [error, setError] = useState('');
  // Which level the sheet is showing: {}, { nation } or { nation, region }.
  const [at, setAt] = useState({});

  async function show() {
    setAt({});
    setError('');
    setOpen(true);
    try {
      setPlaces((await api.get('/places/jobs')).data);
    } catch (err) {
      setError(apiError(err, 'Could not load locations.'));
    }
  }

  const back = () => {
    if (at.region) setAt({ nation: at.nation });
    else if (at.nation) setAt({});
    else setOpen(false);
  };
  const pick = (place) => {
    onChange(place);
    setOpen(false);
  };

  const nation = places?.nations.find((n) => n.name === at.nation);
  const region = nation?.regions.find((r) => r.name === at.region);
  const is = (place) => JSON.stringify(place) === JSON.stringify(value);

  return (
    <>
      <PlaceTrigger label="Location" text={nameOf(value)} on={Boolean(value)} onPress={show} />
      <Sheet visible={open} title={at.region || at.nation || 'Choose a location'} onClose={() => setOpen(false)} onBack={back}>
        <Banner text={error} tone="danger" />
        {!places && !error && <Loading />}
        {!!places && !nation && (
          <View>
            <PlaceRow icon="earth-outline" title="All of the UK" count={places.total} on={!value} onPress={() => pick(null)} />
            <PlaceRow
              icon="home-outline"
              title="Remote"
              count={places.remote}
              on={Boolean(value?.remote)}
              disabled={!places.remote}
              onPress={() => pick({ remote: 1 })}
            />
            {places.nations.map((n) => (
              <PlaceRow
                key={n.name}
                icon="location-outline"
                title={n.name}
                count={n.count}
                more
                disabled={!n.count}
                onPress={() => setAt({ nation: n.name })}
              />
            ))}
          </View>
        )}
        {!!nation && !region && (
          <View>
            <PlaceRow
              title={`All of ${nation.name}`}
              count={nation.count}
              on={is({ nation: nation.name })}
              onPress={() => pick({ nation: nation.name })}
            />
            {nation.regions.map((r) => (
              <PlaceRow
                key={r.name}
                title={r.name}
                count={r.count}
                more
                onPress={() => setAt({ nation: nation.name, region: r.name })}
              />
            ))}
          </View>
        )}
        {!!region && (
          <View>
            <PlaceRow
              title={`All of ${region.name}`}
              count={region.count}
              on={is({ nation: nation.name, region: region.name })}
              onPress={() => pick({ nation: nation.name, region: region.name })}
            />
            {region.towns.map((t) => {
              const place = { nation: nation.name, region: region.name, town: t.name };
              return <PlaceRow key={t.name} title={t.name} count={t.count} on={is(place)} onPress={() => pick(place)} />;
            })}
          </View>
        )}
      </Sheet>
    </>
  );
}
