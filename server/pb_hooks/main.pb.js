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
