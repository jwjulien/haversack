/// <reference path="../pb_data/types.d.ts" />

/**
 * Automatically attribute `trip_entries` mutations to the authenticated user
 * so check-offs, skips, and edits always record `updated_by`.
 */
onRecordCreateRequest((e) => {
  if (e.auth && e.record) {
    e.record.set('updated_by', e.auth.id);
  }
  return e.next();
}, 'trip_entries');

onRecordUpdateRequest((e) => {
  if (e.auth && e.record) {
    e.record.set('updated_by', e.auth.id);
  }
  return e.next();
}, 'trip_entries');

onRecordCreateRequest((e) => {
  if (e.auth && e.record && !e.record.getString('author')) {
    e.record.set('author', e.auth.id);
  }
  return e.next();
}, 'journal_entries');

onRecordCreateRequest((e) => {
  if (e.auth && e.record && !e.record.getString('uploaded_by')) {
    e.record.set('uploaded_by', e.auth.id);
  }
  return e.next();
}, 'trip_photos');

/**
 * Household & scoped sharing guards:
 * 1. Creating a Household always sets `created_by` and ensures the creator is in `members`.
 * 2. Updating sharing/ownership fields on `trips` or `destinations` is restricted to `owner`s
 *    so `editor`s cannot escalate permissions or reassign ownership.
 * 3. `GET /api/haversack/sharing/directory` lists `{ users, households }` (id, name, member_ids)
 *    for sharing pickers without exposing private `home_label`, `home_latitude`, or `home_longitude`.
 */
onRecordCreateRequest((e) => {
  if (e.auth && e.record) {
    e.record.set('created_by', e.auth.id);
    const members = e.record.getStringSlice('members') || [];
    if (members.indexOf(e.auth.id) === -1) {
      members.push(e.auth.id);
      e.record.set('members', members);
    }
  }
  return e.next();
}, 'households');

onRecordUpdateRequest((e) => {
  if (!e.auth || !e.record) return e.next();
  const orig = e.record.original();
  const origHouseholdId = orig.getString('household');
  const origOwners = orig.getStringSlice('owners') || [];

  let isOwner = origOwners.indexOf(e.auth.id) !== -1;
  if (!isOwner && origHouseholdId) {
    try {
      const hh = e.app.findRecordById('households', origHouseholdId);
      const hhMembers = hh.getStringSlice('members') || [];
      isOwner = hhMembers.indexOf(e.auth.id) !== -1;
    } catch (_) {
      isOwner = false;
    }
  }

  if (!isOwner) {
    const sharingFields = [
      'household',
      'owners',
      'editors',
      'viewers',
      'shared_editor_households',
      'shared_viewer_households',
    ];
    for (let i = 0; i < sharingFields.length; i++) {
      const field = sharingFields[i];
      const before = JSON.stringify(orig.get(field) || '');
      const after = JSON.stringify(e.record.get(field) || '');
      if (before !== after) {
        throw new ForbiddenError('Only trip owners can change sharing or ownership settings.');
      }
    }
  }
  return e.next();
}, 'trips');

onRecordUpdateRequest((e) => {
  if (!e.auth || !e.record) return e.next();
  const orig = e.record.original();
  const origHouseholdId = orig.getString('household');

  let isOwner = false;
  if (origHouseholdId) {
    try {
      const hh = e.app.findRecordById('households', origHouseholdId);
      const hhMembers = hh.getStringSlice('members') || [];
      isOwner = hhMembers.indexOf(e.auth.id) !== -1;
    } catch (_) {
      isOwner = false;
    }
  }

  if (!isOwner) {
    const sharingFields = [
      'household',
      'shared_editor_households',
      'shared_viewer_households',
      'shared_editors',
      'shared_viewers',
    ];
    for (let i = 0; i < sharingFields.length; i++) {
      const field = sharingFields[i];
      const before = JSON.stringify(orig.get(field) || '');
      const after = JSON.stringify(e.record.get(field) || '');
      if (before !== after) {
        throw new ForbiddenError('Only destination owners can change sharing or ownership settings.');
      }
    }
  }
  return e.next();
}, 'destinations');

routerAdd(
  'GET',
  '/api/haversack/sharing/directory',
  (e) => {
    const userRecords = e.app.findAllRecords('users');
    const usersOut = [];
    for (let i = 0; i < userRecords.length; i++) {
      const u = userRecords[i];
      usersOut.push({
        id: u.id,
        name: u.getString('name') || u.getString('email') || u.id,
        email: u.getString('email') || '',
      });
    }

    let hhRecords = [];
    try {
      hhRecords = e.app.findAllRecords('households');
    } catch (_) {
      hhRecords = [];
    }
    const householdsOut = [];
    for (let i = 0; i < hhRecords.length; i++) {
      const h = hhRecords[i];
      householdsOut.push({
        id: h.id,
        name: h.getString('name') || 'Household',
        member_ids: h.getStringSlice('members') || [],
      });
    }

    return e.json(200, {
      users: usersOut,
      households: householdsOut,
    });
  },
  $apis.requireAuth(),
);

/**
 * User-scoped server-side BYOK AI settings & Gemini proxy routes.
 * Raw API keys live only in the locked `ai_settings` collection and are never returned to clients.
 */
routerAdd(
  'GET',
  '/api/haversack/ai/settings',
  (e) => {
    const defaultModel = 'gemini-3.5-flash-lite';
    let rec = null;
    try {
      rec = e.app.findFirstRecordByFilter('ai_settings', 'user = {:uid}', {
        uid: e.auth.id,
      });
    } catch (_) {
      rec = null;
    }

    if (!rec) {
      return e.json(200, {
        configured: false,
        provider: 'gemini',
        model: defaultModel,
        key_hint: null,
      });
    }

    const key = rec.getString('api_key') || '';
    const hint = key.length >= 4 ? '••••' + key.slice(-4) : key.length > 0 ? '••••' : null;
    return e.json(200, {
      configured: key.length > 0,
      provider: rec.getString('provider') || 'gemini',
      model: rec.getString('model') || defaultModel,
      key_hint: hint,
    });
  },
  $apis.requireAuth(),
);

routerAdd(
  'PUT',
  '/api/haversack/ai/settings',
  (e) => {
    const defaultModel = 'gemini-3.5-flash-lite';
    const body = e.requestInfo().body || {};
    const incomingKey = typeof body.api_key === 'string' ? body.api_key.trim() : '';
    const incomingModel = typeof body.model === 'string' ? body.model.trim() : '';

    let rec = null;
    try {
      rec = e.app.findFirstRecordByFilter('ai_settings', 'user = {:uid}', {
        uid: e.auth.id,
      });
    } catch (_) {
      rec = null;
    }

    if (!rec) {
      if (!incomingKey) {
        return e.json(400, { message: 'API key is required.' });
      }
      const col = e.app.findCollectionByNameOrId('ai_settings');
      rec = new Record(col);
      rec.set('user', e.auth.id);
      rec.set('provider', 'gemini');
      rec.set('api_key', incomingKey);
      rec.set('model', incomingModel || defaultModel);
    } else {
      if (incomingKey) {
        rec.set('api_key', incomingKey);
      }
      if (incomingModel) {
        rec.set('model', incomingModel);
      }
    }

    e.app.save(rec);

    const key = rec.getString('api_key') || '';
    const hint = key.length >= 4 ? '••••' + key.slice(-4) : key.length > 0 ? '••••' : null;
    return e.json(200, {
      configured: key.length > 0,
      provider: rec.getString('provider') || 'gemini',
      model: rec.getString('model') || defaultModel,
      key_hint: hint,
    });
  },
  $apis.requireAuth(),
);

routerAdd(
  'DELETE',
  '/api/haversack/ai/settings',
  (e) => {
    try {
      const rec = e.app.findFirstRecordByFilter('ai_settings', 'user = {:uid}', {
        uid: e.auth.id,
      });
      if (rec) {
        e.app.delete(rec);
      }
    } catch (_) {
      // already absent
    }
    return e.json(200, {
      configured: false,
      provider: 'gemini',
      model: 'gemini-3.5-flash-lite',
      key_hint: null,
    });
  },
  $apis.requireAuth(),
);

routerAdd(
  'POST',
  '/api/haversack/ai/generate',
  (e) => {
    let rec = null;
    try {
      rec = e.app.findFirstRecordByFilter('ai_settings', 'user = {:uid}', {
        uid: e.auth.id,
      });
    } catch (_) {
      rec = null;
    }

    const apiKey = rec ? rec.getString('api_key') : '';
    if (!apiKey) {
      return e.json(400, {
        message: 'Gemini API key is not configured for your account. Add your key in Assistant Settings.',
      });
    }

    const body = e.requestInfo().body || {};
    const requestedModel = typeof body.model === 'string' && body.model.trim() ? body.model.trim() : '';
    const rawModel = requestedModel || rec.getString('model') || 'gemini-3.5-flash-lite';
    const model = rawModel.replace(/^models\//, '');

    if (!/^[a-zA-Z0-9._-]+$/.test(model)) {
      return e.json(400, { message: 'Invalid Gemini model identifier: ' + rawModel });
    }

    const payload = {
      contents: body.contents || [],
    };
    if (body.systemInstruction) {
      payload.systemInstruction = body.systemInstruction;
    }
    if (body.tools) {
      payload.tools = body.tools;
    }
    if (body.generationConfig) {
      payload.generationConfig = body.generationConfig;
    }

    const res = $http.send({
      url: 'https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(model) + ':generateContent',
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-goog-api-key': apiKey,
      },
      body: JSON.stringify(payload),
      timeout: 90,
    });

    if (res.statusCode >= 200 && res.statusCode < 300 && res.json) {
      return e.json(200, res.json);
    }

    const upstreamErr =
      (res.json && res.json.error && res.json.error.message) ||
      (res.json && res.json.message) ||
      res.raw ||
      'Empty response from Gemini API.';

    return e.json(502, {
      message: 'Gemini API error (HTTP ' + res.statusCode + ' for "' + model + '"): ' + upstreamErr,
      upstream_status: res.statusCode,
      error: res.json && res.json.error ? res.json.error : { message: upstreamErr },
    });
  },
  $apis.requireAuth(),
);

routerAdd(
  'GET',
  '/api/haversack/ai/models',
  (e) => {
    let rec = null;
    try {
      rec = e.app.findFirstRecordByFilter('ai_settings', 'user = {:uid}', {
        uid: e.auth.id,
      });
    } catch (_) {
      rec = null;
    }

    const apiKey = rec ? rec.getString('api_key') : '';
    if (!apiKey) {
      return e.json(200, { models: [] });
    }

    const res = $http.send({
      url: 'https://generativelanguage.googleapis.com/v1beta/models?pageSize=100',
      method: 'GET',
      headers: {
        'x-goog-api-key': apiKey,
      },
      timeout: 20,
    });

    if (res.statusCode < 200 || res.statusCode >= 300 || !res.json || !Array.isArray(res.json.models)) {
      return e.json(200, { models: [] });
    }

    const models = [];
    for (let i = 0; i < res.json.models.length; i++) {
      const m = res.json.models[i];
      const methods = Array.isArray(m.supportedGenerationMethods) ? m.supportedGenerationMethods : [];
      if (methods.indexOf('generateContent') === -1) continue;
      const id = String(m.name || '').replace(/^models\//, '');
      if (!id || id.indexOf('gemini') === -1) continue;
      models.push({
        id: id,
        label: m.displayName ? m.displayName + ' (' + id + ')' : id,
      });
    }

    return e.json(200, { models: models });
  },
  $apis.requireAuth(),
);

/**
 * Public, unauthenticated Caregiver / Boarder share route for a single Emergency Profile.
 * Serves ONLY the sanitized card matching an active, non-expired `share_token`.
 */
routerAdd('GET', '/api/haversack/emergency-share/{token}', (e) => {
  const token = String(e.request.pathValue('token') || '').trim();
  if (!token || token.length < 16 || !/^[A-Za-z0-9_-]+$/.test(token)) {
    return e.json(404, { message: 'Emergency share link not found or revoked.' });
  }

  let rec = null;
  try {
    rec = e.app.findFirstRecordByFilter('emergency_profiles', 'share_token = {:tok}', {
      tok: token,
    });
  } catch (_) {
    rec = null;
  }

  if (!rec) {
    return e.json(404, { message: 'Emergency share link not found or revoked.' });
  }

  const expiresRaw = rec.getString('share_expires_at') || '';
  if (expiresRaw) {
    const expMs = Date.parse(expiresRaw);
    if (!isNaN(expMs) && expMs < Date.now()) {
      return e.json(410, { message: 'This caregiver share link has expired.' });
    }
  }

  let contacts = [];
  try {
    const raw = rec.get('emergency_contacts');
    if (Array.isArray(raw)) contacts = raw;
  } catch (_) {
    contacts = [];
  }

  return e.json(200, {
    name: rec.getString('name') || '',
    kind: rec.getString('kind') || 'person',
    date_of_birth: rec.getString('date_of_birth') || null,
    blood_type: rec.getString('blood_type') || '',
    allergies: rec.getString('allergies') || '',
    medications: rec.getString('medications') || '',
    conditions: rec.getString('conditions') || '',
    primary_provider: rec.getString('primary_provider') || '',
    emergency_clinic: rec.getString('emergency_clinic') || '',
    pharmacy: rec.getString('pharmacy') || '',
    insurance_provider: rec.getString('insurance_provider') || '',
    insurance_policy: rec.getString('insurance_policy') || '',
    insurance_phone: rec.getString('insurance_phone') || '',
    emergency_contacts: contacts,
    notes: rec.getString('notes') || '',
    share_expires_at: expiresRaw || null,
    updated: rec.getString('updated') || '',
  });
});

/**
 * Keyless OpenStreetMap Nominatim lookup (with Overpass fallback) for nearby hospitals,
 * urgent care clinics, and (optionally) veterinary clinics around a Lodging stay's coordinates.
 */
routerAdd(
  'POST',
  '/api/haversack/emergency/nearby',
  (e) => {
    const body = e.requestInfo().body || {};
    const lat = Number(body.latitude);
    const lng = Number(body.longitude);
    const includeVet = Boolean(body.include_vet);
    const radiusKm = Math.min(Math.max((Number(body.radius_m) || 50000) / 1000, 5), 80);

    if (!isFinite(lat) || !isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
      return e.json(400, { message: 'Valid latitude and longitude are required.' });
    }

    const toRad = (deg) => (deg * Math.PI) / 180;
    const haversineKm = (lat1, lng1, lat2, lng2) => {
      const R = 6371;
      const dLat = toRad(lat2 - lat1);
      const dLng = toRad(lng2 - lng1);
      const a =
        Math.sin(dLat / 2) * Math.sin(dLat / 2) +
        Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
      return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    };

    const dLat = radiusKm / 111.0;
    const cosLat = Math.max(0.2, Math.cos(toRad(lat)));
    const dLng = radiusKm / (111.0 * cosLat);
    const viewbox =
      (lng - dLng).toFixed(5) +
      ',' +
      (lat + dLat).toFixed(5) +
      ',' +
      (lng + dLng).toFixed(5) +
      ',' +
      (lat - dLat).toFixed(5);

    const searches = [
      { q: 'hospital', kind: 'hospital', limit: 6 },
      { q: 'urgent care', kind: 'urgent_care', limit: 4 },
    ];
    if (includeVet) {
      searches.push({ q: 'veterinary', kind: 'vet', limit: 4 });
    }

    const medical = [];
    const vets = [];
    const seenNames = {};
    let hadHttpSuccess = false;
    let lastStatus = 0;

    for (let s = 0; s < searches.length; s++) {
      const spec = searches[s];
      const url =
        'https://nominatim.openstreetmap.org/search?format=jsonv2&q=' +
        encodeURIComponent(spec.q) +
        '&viewbox=' +
        encodeURIComponent(viewbox) +
        '&bounded=1&limit=' +
        spec.limit +
        '&extratags=1&addressdetails=1';

      let res = null;
      try {
        res = $http.send({
          url: url,
          method: 'GET',
          headers: {
            accept: 'application/json',
            'user-agent': 'Haversack/1.0 (personal travel planner)',
          },
          timeout: 12,
        });
      } catch (_) {
        continue;
      }

      lastStatus = res ? res.statusCode : 0;
      if (!res || res.statusCode < 200 || res.statusCode >= 300 || !Array.isArray(res.json)) {
        continue;
      }
      hadHttpSuccess = true;

      for (let i = 0; i < res.json.length; i++) {
        const el = res.json[i];
        const name = String(el.name || '').trim();
        if (!name) continue;

        const elLat = Number(el.lat);
        const elLng = Number(el.lon);
        if (!isFinite(elLat) || !isFinite(elLng)) continue;

        const distKm = Number(haversineKm(lat, lng, elLat, elLng).toFixed(1));
        if (distKm > radiusKm * 1.2) continue;

        const dedupeKey = name.toLowerCase();
        if (seenNames[dedupeKey]) continue;
        seenNames[dedupeKey] = true;

        const extra = el.extratags || {};
        const addr = el.address || {};
        const streetLine = [addr.house_number, addr.road].filter(Boolean).join(' ');
        const city = addr.city || addr.town || addr.village || addr.hamlet || '';
        const addrParts = [streetLine, city, addr.state, addr.postcode].filter(Boolean);
        const address = addrParts.join(', ') || String(el.display_name || '').split(',').slice(1, 4).join(',').trim();

        const item = {
          name: name,
          kind: spec.kind,
          address: address,
          phone: String(extra.phone || extra['contact:phone'] || '').trim(),
          latitude: Number(elLat.toFixed(6)),
          longitude: Number(elLng.toFixed(6)),
          distance_km: distKm,
        };

        if (spec.kind === 'vet') vets.push(item);
        else medical.push(item);
      }
    }

    if (!hadHttpSuccess) {
      return e.json(200, {
        facilities: [],
        warning:
          'OpenStreetMap Nominatim lookup did not respond (HTTP ' +
          lastStatus +
          '). Try again in a moment or add facilities manually.',
      });
    }

    medical.sort((a, b) => a.distance_km - b.distance_km);
    vets.sort((a, b) => a.distance_km - b.distance_km);

    const out = medical.slice(0, 3).concat(includeVet ? vets.slice(0, 2) : []);
    return e.json(200, { facilities: out });
  },
  $apis.requireAuth(),
);

/**
 * Keyless Place Discovery: Nearby search combining Wikipedia GeoSearch + OSM Overpass.
 * GET /api/haversack/discover/nearby?lat=<n>&lng=<n>&radius_m=<n>&lens=notable|outdoors|culture|all
 */
routerAdd(
  'GET',
  '/api/haversack/discover/nearby',
  (e) => {
    const info = e.requestInfo();
    const q = info.query || {};
    const lat = Number(q.lat);
    const lng = Number(q.lng);
    if (!isFinite(lat) || !isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
      throw new BadRequestError('Valid lat and lng query parameters are required.');
    }

    const rawRadius = Number(q.radius_m);
    const radiusM = Math.max(500, Math.min(50000, isFinite(rawRadius) && rawRadius > 0 ? Math.round(rawRadius) : 15000));
    const rawLens = String(q.lens || 'all').toLowerCase();
    const lens =
      rawLens === 'notable' || rawLens === 'outdoors' || rawLens === 'culture' || rawLens === 'all'
        ? rawLens
        : 'all';

    const cacheKey =
      'discover:nearby:' +
      lat.toFixed(3) +
      ',' +
      lng.toFixed(3) +
      ':' +
      Math.round(radiusM / 250) * 250 +
      ':' +
      lens;
    const nowMs = Date.now();
    try {
      const cached = $app.store().get(cacheKey);
      if (cached && cached.expiresAt > nowMs && cached.payload) {
        return e.json(200, cached.payload);
      }
    } catch (_) {
      // ignore store errors
    }

    const toRad = (deg) => (deg * Math.PI) / 180;
    const haversineM = (lat1, lng1, lat2, lng2) => {
      const R = 6371000;
      const dLat = toRad(lat2 - lat1);
      const dLng = toRad(lng2 - lng1);
      const a =
        Math.sin(dLat / 2) * Math.sin(dLat / 2) +
        Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
      return Math.round(R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
    };

    const inferWikiCategory = (title, summary) => {
      const text = (title + ' ' + summary).toLowerCase();
      if (/\b(state park|national park|forest|waterfall|beach|trail|lake|island|mountain|canyon|preserve|wildlife|reef)\b/.test(text)) {
        return 'park';
      }
      if (/\b(campground|hotel|resort|inn|lodge|motel)\b/.test(text)) return 'lodging';
      if (/\b(restaurant|brewery|distillery|winery|cafe|pub|bakery|diner)\b/.test(text)) return 'restaurant';
      if (/\b(museum|lighthouse|castle|fort|theater|theatre|aquarium|zoo|gardens|monument|memorial|historic)\b/.test(text)) {
        return 'activity';
      }
      return 'activity';
    };

    const inferOsmCategory = (tags) => {
      const tourism = String(tags.tourism || '');
      const leisure = String(tags.leisure || '');
      const natural = String(tags.natural || '');
      const amenity = String(tags.amenity || '');
      const craft = String(tags.craft || '');
      const historic = String(tags.historic || '');
      if (tourism === 'camp_site' || tourism === 'caravan_site' || tourism === 'hotel' || tourism === 'resort') {
        return 'lodging';
      }
      if (
        leisure === 'park' ||
        leisure === 'nature_reserve' ||
        natural === 'waterfall' ||
        natural === 'beach' ||
        natural === 'peak' ||
        tourism === 'viewpoint' ||
        tourism === 'picnic_site'
      ) {
        return 'park';
      }
      if (
        amenity === 'restaurant' ||
        amenity === 'cafe' ||
        amenity === 'pub' ||
        amenity === 'bar' ||
        craft === 'brewery' ||
        craft === 'distillery' ||
        craft === 'winery'
      ) {
        return 'restaurant';
      }
      if (tourism === 'museum' || tourism === 'gallery' || tourism === 'attraction' || historic || amenity === 'theatre') {
        return 'activity';
      }
      return 'other';
    };

    const buildOsmAddress = (tags) => {
      const street = [tags['addr:housenumber'], tags['addr:street']].filter(Boolean).join(' ');
      const parts = [street, tags['addr:city'], tags['addr:state'], tags['addr:postcode']].filter(Boolean);
      return parts.join(', ');
    };

    const buildOsmSummary = (tags) => {
      if (tags.description) return String(tags.description).trim();
      const bits = [];
      if (tags.tourism) bits.push(String(tags.tourism).replace(/_/g, ' '));
      if (tags.craft) bits.push(String(tags.craft).replace(/_/g, ' '));
      if (tags.natural) bits.push(String(tags.natural).replace(/_/g, ' '));
      if (tags.leisure) bits.push(String(tags.leisure).replace(/_/g, ' '));
      if (tags.historic) bits.push('historic ' + String(tags.historic).replace(/_/g, ' '));
      if (tags.cuisine) bits.push('cuisine: ' + String(tags.cuisine).replace(/;/g, ', ').replace(/_/g, ' '));
      if (tags.opening_hours) bits.push('Hours: ' + String(tags.opening_hours));
      return bits.join(' · ');
    };

    const items = [];
    const warnings = [];
    const headers = {
      'User-Agent': 'HaversackTravelPlanner/1.0 (https://github.com/haversack)',
      Accept: 'application/json',
    };

    // 1. Wikipedia GeoSearch + summaries (Notable & Novel)
    if (lens === 'notable' || lens === 'all') {
      const wikiRadius = Math.min(radiusM, 10000);
      const wikiUrl =
        'https://en.wikipedia.org/w/api.php?action=query&generator=geosearch&ggscoord=' +
        encodeURIComponent(lat + '|' + lng) +
        '&ggsradius=' +
        wikiRadius +
        '&ggslimit=25&prop=coordinates|pageimages|extracts|info&exintro=1&explaintext=1&exsentences=3&inprop=url&piprop=thumbnail&pithumbsize=320&format=json';
      try {
        const wRes = $http.send({ url: wikiUrl, method: 'GET', headers, timeout: 10 });
        if (wRes && wRes.statusCode >= 200 && wRes.statusCode < 300 && wRes.json && wRes.json.query && wRes.json.query.pages) {
          const pages = wRes.json.query.pages;
          const keys = Object.keys(pages);
          for (let i = 0; i < keys.length; i++) {
            const p = pages[keys[i]];
            if (!p || !p.title || !Array.isArray(p.coordinates) || p.coordinates.length === 0) continue;
            const pLat = Number(p.coordinates[0].lat);
            const pLng = Number(p.coordinates[0].lon);
            if (!isFinite(pLat) || !isFinite(pLng)) continue;
            const summary = String(p.extract || '').trim();
            items.push({
              externalId: 'wiki:' + p.pageid,
              source: 'wikipedia',
              lens: 'notable',
              name: String(p.title).trim(),
              category: inferWikiCategory(String(p.title), summary),
              latitude: Number(pLat.toFixed(6)),
              longitude: Number(pLng.toFixed(6)),
              summary: summary,
              address: '',
              url: String(p.fullurl || ''),
              wikipediaUrl: String(p.fullurl || ''),
              thumbnailUrl: p.thumbnail && p.thumbnail.source ? String(p.thumbnail.source) : null,
              tags: [],
              distanceM: haversineM(lat, lng, pLat, pLng),
            });
          }
        } else {
          warnings.push('Wikipedia GeoSearch did not respond cleanly.');
        }
      } catch (_) {
        warnings.push('Wikipedia GeoSearch timed out.');
      }
    }

    // 2. OpenStreetMap Overpass (fast bbox node/way query + automatic mirror failover)
    if (lens === 'outdoors' || lens === 'culture' || lens === 'all') {
      const osmRadius = Math.min(radiusM, 25000);
      const latDelta = osmRadius / 111320;
      const cosLat = Math.max(0.2, Math.cos(toRad(lat)));
      const lngDelta = osmRadius / (111320 * cosLat);
      const bbox =
        (lat - latDelta).toFixed(4) +
        ',' +
        (lng - lngDelta).toFixed(4) +
        ',' +
        (lat + latDelta).toFixed(4) +
        ',' +
        (lng + lngDelta).toFixed(4);

      const clauses = [];
      if (lens === 'outdoors' || lens === 'all') {
        clauses.push('node["tourism"~"^(viewpoint|camp_site|picnic_site|attraction)$"]["name"];');
        clauses.push('way["tourism"~"^(viewpoint|camp_site|attraction)$"]["name"];');
        clauses.push('node["natural"~"^(waterfall|beach|peak)$"]["name"];');
        clauses.push('way["leisure"~"^(nature_reserve|park)$"]["name"];');
        clauses.push('node["man_made"="lighthouse"]["name"];');
      }
      if (lens === 'culture' || lens === 'all') {
        clauses.push('node["tourism"~"^(museum|gallery)$"]["name"];');
        clauses.push('way["tourism"~"^(museum|gallery)$"]["name"];');
        clauses.push('node["craft"~"^(brewery|distillery|winery)$"]["name"];');
        clauses.push('node["amenity"~"^(restaurant|cafe|pub|bar|theatre)$"]["name"]["website"];');
      }
      const overpassQuery = '[out:json][timeout:8][bbox:' + bbox + '];(' + clauses.join('') + ');out center tags 45;';

      const envMirror = ($os.getenv('HAVERSACK_OVERPASS_URL') || '').trim();
      const mirrors = envMirror
        ? [envMirror]
        : [
            'https://overpass.private.coffee/api/interpreter',
            'https://overpass-api.de/api/interpreter',
          ];

      let oRes = null;
      let lastStatus = 0;
      for (let m = 0; m < mirrors.length; m++) {
        try {
          const attempt = $http.send({
            url: mirrors[m],
            method: 'POST',
            headers: {
              'User-Agent': 'HaversackTravelPlanner/1.0 (https://github.com/haversack)',
              'Content-Type': 'application/x-www-form-urlencoded',
              Accept: 'application/json',
            },
            body: 'data=' + encodeURIComponent(overpassQuery),
            timeout: 5,
          });
          lastStatus = attempt ? attempt.statusCode : 0;
          if (attempt && attempt.statusCode >= 200 && attempt.statusCode < 300 && attempt.json && Array.isArray(attempt.json.elements)) {
            oRes = attempt;
            break;
          }
        } catch (_) {
          // try next mirror
        }
      }

      if (oRes && oRes.json && Array.isArray(oRes.json.elements)) {
        const els = oRes.json.elements;
        for (let i = 0; i < els.length; i++) {
          const el = els[i];
          const tags = el.tags || {};
          const name = String(tags.name || '').trim();
          if (!name) continue;
          const elLat = el.lat !== undefined ? Number(el.lat) : el.center ? Number(el.center.lat) : NaN;
          const elLng = el.lon !== undefined ? Number(el.lon) : el.center ? Number(el.center.lon) : NaN;
          if (!isFinite(elLat) || !isFinite(elLng)) continue;

          const distM = haversineM(lat, lng, elLat, elLng);
          if (distM > osmRadius * 1.15) continue;

          const isCulture =
            tags.tourism === 'museum' ||
            tags.tourism === 'gallery' ||
            Boolean(tags.craft) ||
            Boolean(tags.amenity);
          const itemLens = isCulture ? 'culture' : 'outdoors';
          const website = String(tags.website || tags['contact:website'] || '').trim();
          const wikiTag = String(tags.wikipedia || '').trim();
          const wikiUrl = wikiTag
            ? 'https://en.wikipedia.org/wiki/' + encodeURIComponent(wikiTag.replace(/^[a-z]{2}:/, '').replace(/ /g, '_'))
            : '';
          const osmTags = [];
          if (tags['addr:city']) osmTags.push(String(tags['addr:city']).trim());
          if (tags.cuisine) osmTags.push(String(tags.cuisine).split(';')[0].replace(/_/g, ' ').trim());

          items.push({
            externalId: 'osm:' + el.type + ':' + el.id,
            source: 'osm',
            lens: itemLens,
            name: name,
            category: inferOsmCategory(tags),
            latitude: Number(elLat.toFixed(6)),
            longitude: Number(elLng.toFixed(6)),
            summary: buildOsmSummary(tags),
            address: buildOsmAddress(tags),
            url: website || wikiUrl,
            wikipediaUrl: wikiUrl,
            thumbnailUrl: null,
            tags: osmTags,
            distanceM: distM,
          });
        }
      } else {
        // Fast keyless fallback: bounded OpenStreetMap Nominatim category queries
        const viewbox =
          (lng - lngDelta).toFixed(4) +
          ',' +
          (lat + latDelta).toFixed(4) +
          ',' +
          (lng + lngDelta).toFixed(4) +
          ',' +
          (lat - latDelta).toFixed(4);
        const nomSpecs = [];
        if (lens === 'outdoors' || lens === 'all') {
          nomSpecs.push({ q: 'campground', lens: 'outdoors', cat: 'lodging', limit: 6 });
          nomSpecs.push({ q: 'park', lens: 'outdoors', cat: 'park', limit: 6 });
          nomSpecs.push({ q: 'waterfall', lens: 'outdoors', cat: 'park', limit: 4 });
        }
        if (lens === 'culture' || lens === 'all') {
          nomSpecs.push({ q: 'restaurant', lens: 'culture', cat: 'restaurant', limit: 8 });
          nomSpecs.push({ q: 'brewery', lens: 'culture', cat: 'restaurant', limit: 4 });
          nomSpecs.push({ q: 'museum', lens: 'culture', cat: 'activity', limit: 5 });
        }

        let nomSucceeded = false;
        for (let s = 0; s < nomSpecs.length; s++) {
          const spec = nomSpecs[s];
          const nomUrl =
            'https://nominatim.openstreetmap.org/search?format=jsonv2&bounded=1&addressdetails=1&extratags=1&limit=' +
            spec.limit +
            '&viewbox=' +
            encodeURIComponent(viewbox) +
            '&q=' +
            encodeURIComponent(spec.q);
          try {
            const nRes = $http.send({ url: nomUrl, method: 'GET', headers, timeout: 6 });
            if (!nRes || nRes.statusCode < 200 || nRes.statusCode >= 300 || !Array.isArray(nRes.json)) {
              continue;
            }
            nomSucceeded = true;
            for (let i = 0; i < nRes.json.length; i++) {
              const el = nRes.json[i];
              const name = String(el.name || '').trim();
              if (!name) continue;
              const elLat = Number(el.lat);
              const elLng = Number(el.lon);
              if (!isFinite(elLat) || !isFinite(elLng)) continue;
              const distM = haversineM(lat, lng, elLat, elLng);
              if (distM > osmRadius * 1.2) continue;

              const extra = el.extratags || {};
              const addr = el.address || {};
              const street = [addr.house_number, addr.road].filter(Boolean).join(' ');
              const city = addr.city || addr.town || addr.village || addr.hamlet || '';
              const address = [street, city, addr.state, addr.postcode].filter(Boolean).join(', ');
              const website = String(extra.website || extra['contact:website'] || extra.url || '').trim();
              const wikiTag = String(extra.wikipedia || '').trim();
              const wikiUrl = wikiTag
                ? 'https://en.wikipedia.org/wiki/' + encodeURIComponent(wikiTag.replace(/^[a-z]{2}:/, '').replace(/ /g, '_'))
                : '';
              const summaryBits = [];
              if (extra.cuisine) summaryBits.push('cuisine: ' + String(extra.cuisine).replace(/;/g, ', ').replace(/_/g, ' '));
              if (extra.opening_hours) summaryBits.push('Hours: ' + String(extra.opening_hours));
              const nomTags = city ? [city] : [];

              items.push({
                externalId: 'nom:' + el.place_id,
                source: 'osm',
                lens: spec.lens,
                name: name,
                category: spec.cat,
                latitude: Number(elLat.toFixed(6)),
                longitude: Number(elLng.toFixed(6)),
                summary: summaryBits.join(' · '),
                address: address,
                url: website || wikiUrl,
                wikipediaUrl: wikiUrl,
                thumbnailUrl: null,
                tags: nomTags,
                distanceM: distM,
              });
            }
          } catch (_) {
            // continue other specs
          }
        }

        if (!nomSucceeded) {
          warnings.push(
            'OpenStreetMap lookup is currently busy (HTTP ' +
              lastStatus +
              '); showing Wikipedia results.',
          );
        }
      }
    }

    // Deduplicate by normalized name (preferring Wikipedia entry while merging OSM address/url)
    const byNorm = {};
    const deduped = [];
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      const norm = it.name.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
      if (!norm) continue;
      if (byNorm[norm]) {
        const existing = byNorm[norm];
        if (!existing.address && it.address) existing.address = it.address;
        if (!existing.url && it.url) existing.url = it.url;
        if (!existing.wikipediaUrl && it.wikipediaUrl) existing.wikipediaUrl = it.wikipediaUrl;
        if (!existing.thumbnailUrl && it.thumbnailUrl) existing.thumbnailUrl = it.thumbnailUrl;
        if (!existing.summary && it.summary) existing.summary = it.summary;
        continue;
      }
      byNorm[norm] = it;
      deduped.push(it);
    }

    // Sort: Wikipedia & items with thumbnails/websites slightly boosted, then closest distance
    deduped.sort((a, b) => {
      const scoreA = (a.source === 'wikipedia' ? -800 : 0) + (a.url ? -250 : 0) + a.distanceM;
      const scoreB = (b.source === 'wikipedia' ? -800 : 0) + (b.url ? -250 : 0) + b.distanceM;
      return scoreA - scoreB;
    });

    const payload = { items: deduped.slice(0, 60), warnings: warnings };
    try {
      if (deduped.length > 0) {
        $app.store().set(cacheKey, { expiresAt: nowMs + 15 * 60 * 1000, payload: payload });
      }
    } catch (_) {
      // ignore cache write failure
    }
    return e.json(200, payload);
  },
  $apis.requireAuth(),
);

/**
 * Keyless Place Search / Lookup via OpenStreetMap Nominatim.
 * GET /api/haversack/discover/search?q=<query>&lat=<optional>&lng=<optional>
 */
routerAdd(
  'GET',
  '/api/haversack/discover/search',
  (e) => {
    const info = e.requestInfo();
    const q = info.query || {};
    const query = String(q.q || '').trim();
    if (query.length < 2) {
      return e.json(200, { items: [] });
    }

    const lat = q.lat !== undefined && q.lat !== '' ? Number(q.lat) : NaN;
    const lng = q.lng !== undefined && q.lng !== '' ? Number(q.lng) : NaN;
    const hasBias = isFinite(lat) && isFinite(lng);

    const cacheKey =
      'discover:search:' +
      query.toLowerCase() +
      (hasBias ? ':' + lat.toFixed(1) + ',' + lng.toFixed(1) : '');
    const nowMs = Date.now();
    try {
      const cached = $app.store().get(cacheKey);
      if (cached && cached.expiresAt > nowMs && cached.payload) {
        return e.json(200, cached.payload);
      }
    } catch (_) {
      // ignore
    }

    let url =
      'https://nominatim.openstreetmap.org/search?format=jsonv2&addressdetails=1&extratags=1&namedetails=1&limit=8&q=' +
      encodeURIComponent(query);
    if (hasBias) {
      const d = 1.5;
      url += '&viewbox=' + (lng - d) + ',' + (lat + d) + ',' + (lng + d) + ',' + (lat - d);
    }

    let res;
    try {
      res = $http.send({
        url: url,
        method: 'GET',
        headers: {
          'User-Agent': 'HaversackTravelPlanner/1.0 (https://github.com/haversack)',
          Accept: 'application/json',
        },
        timeout: 10,
      });
    } catch (_) {
      return e.json(200, { items: [], warning: 'Place lookup timed out. You can still enter details manually.' });
    }

    if (!res || res.statusCode < 200 || res.statusCode >= 300 || !Array.isArray(res.json)) {
      return e.json(200, { items: [], warning: 'Place lookup is temporarily unavailable.' });
    }

    const inferCategory = (cls, type) => {
      const c = String(cls || '').toLowerCase();
      const t = String(type || '').toLowerCase();
      if (c === 'boundary' || c === 'place') return 'area';
      if (t === 'camp_site' || t === 'hotel' || t === 'motel' || t === 'resort' || t === 'hostel') return 'lodging';
      if (t === 'restaurant' || t === 'cafe' || t === 'pub' || t === 'bar' || t === 'brewery' || t === 'winery' || t === 'distillery') {
        return 'restaurant';
      }
      if (c === 'leisure' || c === 'natural' || t === 'park' || t === 'national_park' || t === 'viewpoint' || t === 'beach') {
        return 'park';
      }
      if (c === 'shop') return 'shop';
      if (c === 'tourism' || c === 'historic') return 'activity';
      return 'other';
    };

    const items = [];
    for (let i = 0; i < res.json.length; i++) {
      const el = res.json[i];
      const elLat = Number(el.lat);
      const elLng = Number(el.lon);
      if (!isFinite(elLat) || !isFinite(elLng)) continue;
      const name = String(el.name || (el.display_name || '').split(',')[0] || '').trim();
      if (!name) continue;

      const addr = el.address || {};
      const extra = el.extratags || {};
      const street = [addr.house_number, addr.road].filter(Boolean).join(' ');
      const city = addr.city || addr.town || addr.village || addr.hamlet || '';
      const addrParts = [street, city, addr.state, addr.postcode, addr.country].filter(Boolean);
      const address = addrParts.join(', ') || String(el.display_name || '');

      const tags = [];
      if (city && city.toLowerCase() !== name.toLowerCase()) tags.push(city);
      if (addr.state && addr.state.toLowerCase() !== name.toLowerCase()) tags.push(addr.state);

      const website = String(extra.website || extra['contact:website'] || extra.url || '').trim();
      const wikiTag = String(extra.wikipedia || '').trim();
      const wikiUrl = wikiTag
        ? 'https://en.wikipedia.org/wiki/' + encodeURIComponent(wikiTag.replace(/^[a-z]{2}:/, '').replace(/ /g, '_'))
        : '';

      const cat = inferCategory(el.class, el.type);
      items.push({
        externalId: 'nom:' + el.place_id,
        source: 'nominatim',
        lens: cat === 'park' ? 'outdoors' : cat === 'restaurant' ? 'culture' : 'notable',
        name: name,
        category: cat,
        latitude: Number(elLat.toFixed(6)),
        longitude: Number(elLng.toFixed(6)),
        summary: String(el.display_name || ''),
        address: address,
        url: website || wikiUrl,
        wikipediaUrl: wikiUrl,
        thumbnailUrl: null,
        tags: tags,
        distanceM: null,
      });
    }

    const payload = { items: items };
    try {
      if (items.length > 0) {
        $app.store().set(cacheKey, { expiresAt: nowMs + 15 * 60 * 1000, payload: payload });
      }
    } catch (_) {
      // ignore
    }
    return e.json(200, payload);
  },
  $apis.requireAuth(),
);

/**
 * Keyless Wikivoyage Region Guide lookup & listing parser (See / Do / Eat / Drink / Sleep / Buy).
 * GET /api/haversack/discover/region?q=<region_or_town>
 */
routerAdd(
  'GET',
  '/api/haversack/discover/region',
  (e) => {
    const info = e.requestInfo();
    const q = info.query || {};
    const rawQuery = String(q.q || '').trim();
    if (rawQuery.length < 2) {
      return e.json(200, { guide: null });
    }

    const cacheKey = 'discover:region:' + rawQuery.toLowerCase();
    const nowMs = Date.now();
    try {
      const cached = $app.store().get(cacheKey);
      if (cached && cached.expiresAt > nowMs && cached.payload) {
        return e.json(200, cached.payload);
      }
    } catch (_) {
      // ignore
    }

    const headers = {
      'User-Agent': 'HaversackTravelPlanner/1.0 (https://github.com/haversack)',
      Accept: 'application/json',
    };

    const searchCandidates = [rawQuery];
    if (rawQuery.indexOf(',') !== -1) {
      const firstPart = rawQuery.split(',')[0].trim();
      if (firstPart.length >= 2) searchCandidates.push(firstPart);
    }

    let matchedTitle = '';
    for (let c = 0; c < searchCandidates.length; c++) {
      try {
        const osUrl =
          'https://en.wikivoyage.org/w/api.php?action=opensearch&limit=5&format=json&search=' +
          encodeURIComponent(searchCandidates[c]);
        const osRes = $http.send({ url: osUrl, method: 'GET', headers, timeout: 8 });
        if (osRes && osRes.statusCode >= 200 && osRes.statusCode < 300 && Array.isArray(osRes.json) && Array.isArray(osRes.json[1]) && osRes.json[1].length > 0) {
          matchedTitle = String(osRes.json[1][0]).trim();
          break;
        }
      } catch (_) {
        // try next candidate
      }
    }

    if (!matchedTitle) {
      return e.json(200, { guide: null });
    }

    let pageRes;
    try {
      const pUrl =
        'https://en.wikivoyage.org/w/api.php?action=query&prop=revisions|info|extracts&rvprop=content&rvslots=main&inprop=url&exintro=1&explaintext=1&exsentences=3&redirects=1&format=json&titles=' +
        encodeURIComponent(matchedTitle);
      pageRes = $http.send({ url: pUrl, method: 'GET', headers, timeout: 10 });
    } catch (_) {
      return e.json(200, { guide: null });
    }

    if (!pageRes || pageRes.statusCode < 200 || pageRes.statusCode >= 300 || !pageRes.json || !pageRes.json.query || !pageRes.json.query.pages) {
      return e.json(200, { guide: null });
    }

    const pages = pageRes.json.query.pages;
    const pageKeys = Object.keys(pages);
    if (pageKeys.length === 0) return e.json(200, { guide: null });
    const page = pages[pageKeys[0]];
    if (!page || page.missing !== undefined) return e.json(200, { guide: null });

    const pageTitle = String(page.title || matchedTitle).trim();
    const pageUrl = String(page.fullurl || 'https://en.wikivoyage.org/wiki/' + encodeURIComponent(pageTitle.replace(/ /g, '_')));
    const pageSummary = String(page.extract || '').trim();
    const wikitext =
      page.revisions &&
      page.revisions[0] &&
      page.revisions[0].slots &&
      page.revisions[0].slots.main
        ? String(page.revisions[0].slots.main['*'] || '')
        : '';

    const stripWikitext = (raw) => {
      if (!raw) return '';
      let s = String(raw);
      // [[target|label]] -> label, [[target]] -> target
      s = s.replace(/\[\[[^\]|]+\|([^\]]+)\]\]/g, '$1');
      s = s.replace(/\[\[([^\]]+)\]\]/g, '$1');
      // [https://... label] -> label
      s = s.replace(/\[https?:\/\/[^\s\]]+\s+([^\]]+)\]/g, '$1');
      // {{GBP|15}} or {{USD|10}} -> GBP 15
      s = s.replace(/\{\{([A-Za-z]{2,4})\|([^}]+)\}\}/g, '$1 $2');
      // Strip remaining templates & bold/italic markers
      s = s.replace(/\{\{[^}]*\}\}/g, '');
      s = s.replace(/''+/g, '');
      s = s.replace(/<[^>]+>/g, '');
      s = s.replace(/\s+/g, ' ').trim();
      return s;
    };

    const sectionToCategory = (sec) => {
      if (sec === 'eat' || sec === 'drink') return 'restaurant';
      if (sec === 'sleep') return 'lodging';
      if (sec === 'buy') return 'shop';
      return 'activity';
    };

    const sectionToLens = (sec) => {
      if (sec === 'eat' || sec === 'drink' || sec === 'buy') return 'culture';
      return 'notable';
    };

    // Balanced-brace scanner for {{see|...}}, {{do|...}}, {{eat|...}}, {{drink|...}}, {{sleep|...}}, {{buy|...}}, {{listing|...}}
    const listings = [];
    const seenNames = {};
    const templateStartRe = /\{\{\s*(see|do|eat|drink|sleep|buy|listing)\s*\|/gi;
    let m;
    while ((m = templateStartRe.exec(wikitext)) !== null) {
      const kind = m[1].toLowerCase();
      let depth = 2;
      let idx = m.index + m[0].length;
      while (idx < wikitext.length && depth > 0) {
        if (wikitext[idx] === '{' && wikitext[idx + 1] === '{') {
          depth += 2;
          idx += 2;
          continue;
        }
        if (wikitext[idx] === '}' && wikitext[idx + 1] === '}') {
          depth -= 2;
          idx += 2;
          continue;
        }
        idx += 1;
      }
      if (depth !== 0) continue;
      const body = wikitext.slice(m.index + m[0].length, idx - 2);

      // Split top-level pipe parameters (ignoring pipes inside [[...]] or {{...}})
      const params = {};
      let buf = '';
      let braceD = 0;
      let bracketD = 0;
      const flushParam = (segment) => {
        const eq = segment.indexOf('=');
        if (eq === -1) return;
        const k = segment.slice(0, eq).trim().toLowerCase();
        const v = segment.slice(eq + 1).trim();
        if (k) params[k] = v;
      };
      for (let i = 0; i < body.length; i++) {
        const ch = body[i];
        const next = body[i + 1];
        if (ch === '{' && next === '{') { braceD++; buf += '{{'; i++; continue; }
        if (ch === '}' && next === '}') { braceD = Math.max(0, braceD - 1); buf += '}}'; i++; continue; }
        if (ch === '[' && next === '[') { bracketD++; buf += '[['; i++; continue; }
        if (ch === ']' && next === ']') { bracketD = Math.max(0, bracketD - 1); buf += ']]'; i++; continue; }
        if (ch === '|' && braceD === 0 && bracketD === 0) {
          flushParam(buf);
          buf = '';
          continue;
        }
        buf += ch;
      }
      flushParam(buf);

      const name = stripWikitext(params.name || '');
      if (!name) continue;
      const normName = name.toLowerCase();
      if (seenNames[normName]) continue;
      seenNames[normName] = true;

      const sec = kind === 'listing' ? (params.type ? params.type.toLowerCase() : 'see') : kind;
      const validSec =
        sec === 'see' || sec === 'do' || sec === 'eat' || sec === 'drink' || sec === 'sleep' || sec === 'buy'
          ? sec
          : 'see';

      const latNum = params.lat ? Number(params.lat) : NaN;
      const lngNum = params.long ? Number(params.long) : params.lon ? Number(params.lon) : NaN;
      const hasCoords = isFinite(latNum) && isFinite(lngNum) && latNum >= -90 && latNum <= 90 && lngNum >= -180 && lngNum <= 180;

      const content = stripWikitext(params.content || '');
      const hours = stripWikitext(params.hours || '');
      const price = stripWikitext(params.price || '');
      const summaryParts = [];
      if (content) summaryParts.push(content);
      if (hours) summaryParts.push('Hours: ' + hours);
      if (price) summaryParts.push('Price: ' + price);

      const url = String(params.url || '').trim();
      const wikiTag = String(params.wikipedia || '').trim();
      const wikiUrl = wikiTag
        ? 'https://en.wikipedia.org/wiki/' + encodeURIComponent(wikiTag.replace(/^[a-z]{2}:/, '').replace(/ /g, '_'))
        : '';

      listings.push({
        externalId: 'wv:' + page.pageid + ':' + listings.length,
        source: 'wikivoyage',
        section: validSec,
        lens: sectionToLens(validSec),
        name: name,
        category: sectionToCategory(validSec),
        latitude: hasCoords ? Number(latNum.toFixed(6)) : null,
        longitude: hasCoords ? Number(lngNum.toFixed(6)) : null,
        summary: summaryParts.join(' · '),
        address: stripWikitext(params.address || params.directions || ''),
        url: url || wikiUrl || pageUrl,
        wikipediaUrl: wikiUrl || pageUrl,
        thumbnailUrl: null,
        tags: [pageTitle],
      });

      if (listings.length >= 80) break;
    }

    const payload = {
      guide: {
        title: pageTitle,
        url: pageUrl,
        summary: pageSummary,
        listings: listings,
      },
    };
    try {
      $app.store().set(cacheKey, { expiresAt: nowMs + 30 * 60 * 1000, payload: payload });
    } catch (_) {
      // ignore
    }
    return e.json(200, payload);
  },
  $apis.requireAuth(),
);

/**
 * Keyless Esri World Imagery Wayback catalog proxy (24-hour TTL cache).
 * GET /api/haversack/maps/wayback/releases
 */
routerAdd(
  'GET',
  '/api/haversack/maps/wayback/releases',
  (e) => {
    const cacheKey = 'maps:wayback:releases:v1';
    const nowMs = Date.now();
    try {
      const cached = $app.store().get(cacheKey);
      if (cached && cached.expiresAt > nowMs && cached.payload) {
        return e.json(200, cached.payload);
      }
    } catch (_) {
      // ignore cache read errors
    }

    let res;
    try {
      res = $http.send({
        url: 'https://s3-us-west-2.amazonaws.com/config.maptiles.arcgis.com/waybackconfig.json',
        method: 'GET',
        headers: {
          'User-Agent': 'HaversackTravelPlanner/1.0',
          Accept: 'application/json',
        },
        timeout: 12,
      });
    } catch (err) {
      return e.json(502, {
        error: 'Failed to fetch Esri Wayback release catalog.',
        detail: String(err),
      });
    }

    if (!res || res.statusCode < 200 || res.statusCode >= 300 || !res.json || typeof res.json !== 'object') {
      return e.json(502, { error: 'Esri Wayback catalog returned an invalid response.' });
    }

    const raw = res.json;
    const releases = [];
    const keys = Object.keys(raw);
    for (let i = 0; i < keys.length; i++) {
      const key = keys[i];
      const num = Number(key);
      const item = raw[key];
      if (!Number.isFinite(num) || !item || typeof item !== 'object') continue;
      const itemTitle = String(item.itemTitle || '');
      const dateMatch = itemTitle.match(/(\d{4}-\d{2}-\d{2})/);
      const releaseDateLabel = dateMatch ? dateMatch[1] : '';
      const rawUrl = String(item.itemURL || '');
      const tileUrlTemplate = rawUrl
        ? rawUrl
            .replace('{level}', '{z}')
            .replace('{row}', '{y}')
            .replace('{col}', '{x}')
        : 'https://wayback.maptiles.arcgis.com/arcgis/rest/services/World_Imagery/MapServer/tile/' +
          String(num) +
          '/{z}/{y}/{x}';

      releases.push({
        releaseNum: num,
        releaseDateLabel: releaseDateLabel,
        itemTitle: itemTitle || 'Wayback ' + String(num),
        tileUrlTemplate: tileUrlTemplate,
        layerIdentifier: String(item.layerIdentifier || ''),
      });
    }

    releases.sort((a, b) => {
      if (a.releaseDateLabel !== b.releaseDateLabel) {
        return a.releaseDateLabel < b.releaseDateLabel ? 1 : -1;
      }
      return b.releaseNum - a.releaseNum;
    });

    const payload = {
      releases: releases,
      fetchedAt: new Date(nowMs).toISOString(),
    };
    try {
      $app.store().set(cacheKey, {
        expiresAt: nowMs + 24 * 60 * 60 * 1000,
        payload: payload,
      });
    } catch (_) {
      // ignore
    }
    return e.json(200, payload);
  },
  $apis.requireAuth(),
);

/**
 * Keyless Esri World Imagery Wayback local-changes lookup (6-hour TTL cache per tile).
 * Walks Esri's tilemap `select[0]` jump chain and deduplicates consecutive identical tile sizes.
 * GET /api/haversack/maps/wayback/local-changes?lat=<lat>&lng=<lng>&zoom=<zoom>
 */
routerAdd(
  'GET',
  '/api/haversack/maps/wayback/local-changes',
  (e) => {
    const info = e.requestInfo();
    const q = info.query || {};
    const lat = Number(q.lat);
    const lng = Number(q.lng);
    const rawZoom = Number(q.zoom);
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -85.05 || lat > 85.05 || lng < -180 || lng > 180) {
      return e.json(400, { error: 'Valid lat and lng query parameters are required.' });
    }

    const z = Math.max(8, Math.min(17, Number.isFinite(rawZoom) ? Math.round(rawZoom) : 14));
    const n = Math.pow(2, z);
    const x = Math.max(0, Math.min(n - 1, Math.floor(((lng + 180) / 360) * n)));
    const latRad = (lat * Math.PI) / 180;
    const y = Math.max(
      0,
      Math.min(
        n - 1,
        Math.floor(((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) * n),
      ),
    );

    const nowMs = Date.now();
    const localCacheKey = 'maps:wayback:local:' + z + ':' + y + ':' + x;
    try {
      const cachedLocal = $app.store().get(localCacheKey);
      if (cachedLocal && cachedLocal.expiresAt > nowMs && cachedLocal.payload) {
        return e.json(200, cachedLocal.payload);
      }
    } catch (_) {
      // ignore
    }

    const releasesCacheKey = 'maps:wayback:releases:v1';
    let releases = null;
    try {
      const cachedRel = $app.store().get(releasesCacheKey);
      if (cachedRel && cachedRel.expiresAt > nowMs && cachedRel.payload && Array.isArray(cachedRel.payload.releases)) {
        releases = cachedRel.payload.releases;
      }
    } catch (_) {
      // ignore
    }

    if (!releases) {
      try {
        const cfgRes = $http.send({
          url: 'https://s3-us-west-2.amazonaws.com/config.maptiles.arcgis.com/waybackconfig.json',
          method: 'GET',
          headers: {
            'User-Agent': 'HaversackTravelPlanner/1.0',
            Accept: 'application/json',
          },
          timeout: 12,
        });
        if (cfgRes && cfgRes.statusCode >= 200 && cfgRes.statusCode < 300 && cfgRes.json && typeof cfgRes.json === 'object') {
          const raw = cfgRes.json;
          const parsed = [];
          const keys = Object.keys(raw);
          for (let i = 0; i < keys.length; i++) {
            const key = keys[i];
            const num = Number(key);
            const item = raw[key];
            if (!Number.isFinite(num) || !item || typeof item !== 'object') continue;
            const itemTitle = String(item.itemTitle || '');
            const dateMatch = itemTitle.match(/(\d{4}-\d{2}-\d{2})/);
            const rawUrl = String(item.itemURL || '');
            parsed.push({
              releaseNum: num,
              releaseDateLabel: dateMatch ? dateMatch[1] : '',
              itemTitle: itemTitle || 'Wayback ' + String(num),
              tileUrlTemplate: rawUrl
                ? rawUrl.replace('{level}', '{z}').replace('{row}', '{y}').replace('{col}', '{x}')
                : 'https://wayback.maptiles.arcgis.com/arcgis/rest/services/World_Imagery/MapServer/tile/' +
                  String(num) +
                  '/{z}/{y}/{x}',
              layerIdentifier: String(item.layerIdentifier || ''),
            });
          }
          parsed.sort((a, b) => {
            if (a.releaseDateLabel !== b.releaseDateLabel) {
              return a.releaseDateLabel < b.releaseDateLabel ? 1 : -1;
            }
            return b.releaseNum - a.releaseNum;
          });
          releases = parsed;
          try {
            $app.store().set(releasesCacheKey, {
              expiresAt: nowMs + 24 * 60 * 60 * 1000,
              payload: { releases: parsed, fetchedAt: new Date(nowMs).toISOString() },
            });
          } catch (_) {
            // ignore
          }
        }
      } catch (_) {
        // handled below
      }
    }

    if (!releases || releases.length === 0) {
      return e.json(502, { error: 'Unable to load Esri Wayback release catalog.' });
    }

    const idxByNum = {};
    for (let i = 0; i < releases.length; i++) {
      idxByNum[String(releases[i].releaseNum)] = i;
    }

    const visited = [];
    let idx = 0;
    let hops = 0;
    const maxHops = 80;

    while (idx < releases.length && hops < maxHops) {
      const candidateNum = releases[idx].releaseNum;
      hops++;
      let tmRes;
      try {
        tmRes = $http.send({
          url:
            'https://wayback.maptiles.arcgis.com/arcgis/rest/services/World_Imagery/MapServer/tilemap/' +
            String(candidateNum) +
            '/' +
            String(z) +
            '/' +
            String(y) +
            '/' +
            String(x),
          method: 'GET',
          headers: {
            'User-Agent': 'HaversackTravelPlanner/1.0',
            Accept: 'application/json',
          },
          timeout: 6,
        });
      } catch (_) {
        break;
      }

      if (!tmRes || tmRes.statusCode < 200 || tmRes.statusCode >= 300 || !tmRes.json) {
        break;
      }

      const tm = tmRes.json;
      if (!Array.isArray(tm.data) || tm.data[0] !== 1) {
        break;
      }

      const selectedNum =
        Array.isArray(tm.select) && tm.select.length > 0 && Number.isFinite(Number(tm.select[0])) && Number(tm.select[0]) > 0
          ? Number(tm.select[0])
          : candidateNum;
      const tileSize =
        Array.isArray(tm.size) && tm.size.length > 0 && Number.isFinite(Number(tm.size[0]))
          ? Number(tm.size[0])
          : 0;

      visited.push({ releaseNum: selectedNum, size: tileSize });

      const selIdx = idxByNum[String(selectedNum)];
      const nextIdx = (selIdx !== undefined && selIdx > idx ? selIdx : idx) + 1;
      idx = nextIdx;
    }

    const releaseNums = [];
    for (let i = 0; i < visited.length; i++) {
      const cur = visited[i];
      const next = i + 1 < visited.length ? visited[i + 1] : null;
      if (next && cur.size > 0 && cur.size === next.size) {
        continue;
      }
      if (releaseNums.indexOf(cur.releaseNum) === -1) {
        releaseNums.push(cur.releaseNum);
      }
    }

    const payload = {
      releaseNums: releaseNums,
      tile: { z: z, x: x, y: y },
    };
    try {
      $app.store().set(localCacheKey, {
        expiresAt: nowMs + 6 * 60 * 60 * 1000,
        payload: payload,
      });
    } catch (_) {
      // ignore
    }
    return e.json(200, payload);
  },
  $apis.requireAuth(),
);
