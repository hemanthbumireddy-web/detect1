import { getFirebaseServerConfig } from '../middleware/auth.ts';

function getBaseUrl() {
  const { projectId, firestoreDatabaseId } = getFirebaseServerConfig();
  return `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    projectId
  )}/databases/${encodeURIComponent(firestoreDatabaseId)}/documents`;
}

type FsValue =
  | { stringValue: string }
  | { integerValue: string }
  | { doubleValue: number }
  | { booleanValue: boolean }
  | { timestampValue: string }
  | { nullValue: null }
  | { arrayValue: { values?: FsValue[] } }
  | { mapValue: { fields?: Record<string, FsValue> } };

export function toFsValue(val: unknown): FsValue {
  if (val === null || val === undefined) return { nullValue: null };
  if (typeof val === 'string') return { stringValue: val };
  if (typeof val === 'boolean') return { booleanValue: val };
  if (typeof val === 'number') {
    return Number.isInteger(val) ? { integerValue: String(val) } : { doubleValue: val };
  }
  if (Array.isArray(val)) {
    return { arrayValue: { values: val.map(toFsValue) } };
  }
  if (typeof val === 'object') {
    const fields: Record<string, FsValue> = {};
    for (const [k, v] of Object.entries(val)) {
      if (v !== undefined) {
        fields[k] = toFsValue(v);
      }
    }
    return { mapValue: { fields } };
  }
  return { stringValue: String(val) };
}

export function fromFsValue(val: FsValue): unknown {
  if ('stringValue' in val) return val.stringValue;
  if ('booleanValue' in val) return val.booleanValue;
  if ('integerValue' in val) return Number(val.integerValue);
  if ('doubleValue' in val) return val.doubleValue;
  if ('timestampValue' in val) return val.timestampValue;
  if ('nullValue' in val) return null;
  if ('arrayValue' in val) return (val.arrayValue.values || []).map(fromFsValue);
  if ('mapValue' in val) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(val.mapValue.fields || {})) {
      out[k] = fromFsValue(v);
    }
    return out;
  }
  return null;
}

export function fromFsDocument(doc: {
  name?: string;
  fields?: Record<string, FsValue>;
}): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(doc.fields || {})) {
    out[k] = fromFsValue(v);
  }
  return out;
}

export async function fsGetDoc(
  collectionPath: string,
  docId: string,
  idToken?: string
): Promise<Record<string, unknown> | null> {
  const url = `${getBaseUrl()}/${collectionPath}/${encodeURIComponent(docId)}`;
  const res = await fetch(url, {
    headers: idToken ? { Authorization: `Bearer ${idToken}` } : {},
  });
  if (res.status === 404) return null;
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Firestore read failed (${res.status}): ${errText}`);
  }
  const data = (await res.json()) as { fields?: Record<string, FsValue> };
  return fromFsDocument(data);
}

export async function fsQueryCollection(params: {
  collectionId: string;
  filters?: Array<{ field: string; op: 'EQUAL' | 'IN'; value: unknown }>;
  orderByField?: string;
  direction?: 'ASCENDING' | 'DESCENDING';
  limitCount?: number;
  idToken?: string;
}): Promise<Array<Record<string, unknown>>> {
  const url = `${getBaseUrl()}:runQuery`;
  const whereClauses = (params.filters || []).map((f) => ({
    fieldFilter: {
      field: { fieldPath: f.field },
      op: f.op,
      value: toFsValue(f.value),
    },
  }));

  const structuredQuery: Record<string, unknown> = {
    from: [{ collectionId: params.collectionId }],
    limit: params.limitCount ?? 50,
  };

  if (whereClauses.length === 1) {
    structuredQuery.where = whereClauses[0];
  } else if (whereClauses.length > 1) {
    structuredQuery.where = {
      compositeFilter: {
        op: 'AND',
        filters: whereClauses,
      },
    };
  }

  if (params.orderByField) {
    structuredQuery.orderBy = [
      {
        field: { fieldPath: params.orderByField },
        direction: params.direction ?? 'DESCENDING',
      },
    ];
  }

  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(params.idToken ? { Authorization: `Bearer ${params.idToken}` } : {}),
    },
    body: JSON.stringify({ structuredQuery }),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Firestore query failed (${res.status}): ${errText}`);
  }

  const rows = (await res.json()) as Array<{
    document?: { name?: string; fields?: Record<string, FsValue> };
  }>;

  return rows.filter((r) => Boolean(r.document)).map((r) => fromFsDocument(r.document!));
}

export async function fsCreateWithServerTimestamps(params: {
  collectionPath: string;
  docId: string;
  data: Record<string, unknown>;
  timestampFields: string[];
  idToken: string;
}): Promise<void> {
  const { projectId, firestoreDatabaseId } = getFirebaseServerConfig();
  const docName = `projects/${projectId}/databases/${firestoreDatabaseId}/documents/${params.collectionPath}/${params.docId}`;
  const url = `${getBaseUrl()}:commit`;

  const fields: Record<string, FsValue> = {};
  for (const [k, v] of Object.entries(params.data)) {
    if (v !== undefined) fields[k] = toFsValue(v);
  }

  const fieldTransforms = params.timestampFields.map((fieldPath) => ({
    fieldPath,
    setToServerValue: 'REQUEST_TIME',
  }));

  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${params.idToken}`,
    },
    body: JSON.stringify({
      writes: [
        {
          update: {
            name: docName,
            fields,
          },
          currentDocument: { exists: false },
          updateTransforms: fieldTransforms,
        },
      ],
    }),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Firestore create failed (${res.status}): ${errText}`);
  }
}

export async function fsPatchWithServerTimestamp(params: {
  collectionPath: string;
  docId: string;
  updates: Record<string, unknown>;
  timestampField?: string;
  idToken: string;
}): Promise<void> {
  const { projectId, firestoreDatabaseId } = getFirebaseServerConfig();
  const docName = `projects/${projectId}/databases/${firestoreDatabaseId}/documents/${params.collectionPath}/${params.docId}`;
  const url = `${getBaseUrl()}:commit`;

  const fields: Record<string, FsValue> = {};
  const fieldPaths: string[] = [];
  for (const [k, v] of Object.entries(params.updates)) {
    if (v !== undefined) {
      fields[k] = toFsValue(v);
      fieldPaths.push(k);
    }
  }

  const updateTransforms = params.timestampField
    ? [{ fieldPath: params.timestampField, setToServerValue: 'REQUEST_TIME' }]
    : [];

  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${params.idToken}`,
    },
    body: JSON.stringify({
      writes: [
        {
          update: {
            name: docName,
            fields,
          },
          updateMask: { fieldPaths },
          currentDocument: { exists: true },
          ...(updateTransforms.length > 0 ? { updateTransforms } : {}),
        },
      ],
    }),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Firestore update failed (${res.status}): ${errText}`);
  }
}

export async function fsDeleteDoc(
  collectionPath: string,
  docId: string,
  idToken: string
): Promise<void> {
  const url = `${getBaseUrl()}/${collectionPath}/${encodeURIComponent(docId)}`;
  const res = await fetch(url, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${idToken}` },
  });
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Firestore delete failed (${res.status}): ${errText}`);
  }
}
