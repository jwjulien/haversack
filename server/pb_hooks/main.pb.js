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
