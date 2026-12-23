import { mergeDatasets, normalizeData } from './store.js';

const GITHUB_API = 'https://api.github.com/gists';

const buildHeaders = (token) => ({
  Accept: 'application/vnd.github+json',
  Authorization: `Bearer ${token}`,
  'Content-Type': 'application/json',
  'X-GitHub-Api-Version': '2022-11-28',
  'User-Agent': 'my-life-manager',
});

export const pullFromGist = async (gistConfig) => {
  const { token, gistId, filename = 'my_life_data.json' } = gistConfig || {};
  if (!token || !gistId) {
    throw new Error('GitHub 토큰과 Gist ID가 필요합니다.');
  }
  const res = await fetch(`${GITHUB_API}/${encodeURIComponent(gistId)}`, {
    method: 'GET',
    headers: buildHeaders(token),
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Gist 가져오기 실패 (${res.status}): ${text.slice(0, 200)}`);
  }
  const json = await res.json();
  const file = json.files?.[filename] || Object.values(json.files || {})[0];
  if (!file) {
    throw new Error(`Gist 내에 ${filename} 파일이 없습니다.`);
  }
  let rawText = file.content;
  if (file.truncated && file.raw_url) {
    const rawRes = await fetch(file.raw_url, { headers: { Authorization: `Bearer ${token}` } });
    if (!rawRes.ok) throw new Error('Gist 원본 파일 다운로드 실패');
    rawText = await rawRes.text();
  }
  return {
    data: normalizeData(JSON.parse(rawText)),
    gistId: json.id,
    updatedAt: json.updated_at,
  };
};

export const pushToGist = async (gistConfig, data) => {
  const { token, gistId, filename = 'my_life_data.json' } = gistConfig || {};
  if (!token) {
    throw new Error('GitHub Personal Access Token (gist 권한)이 필요합니다.');
  }
  // Never store tokens or secrets inside synced payload
  const payload = normalizeData(data);
  const body = {
    description: 'My Life Manager — 일정·메모·체중 동기화 데이터 (자동 생성)',
    public: false,
    files: {
      [filename]: {
        content: JSON.stringify(payload, null, 2),
      },
    },
  };

  const url = gistId ? `${GITHUB_API}/${encodeURIComponent(gistId)}` : GITHUB_API;
  const method = gistId ? 'PATCH' : 'POST';

  const res = await fetch(url, {
    method,
    headers: buildHeaders(token),
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Gist 저장 실패 (${res.status}): ${text.slice(0, 200)}`);
  }
  const json = await res.json();
  return {
    gistId: json.id,
    htmlUrl: json.html_url,
    updatedAt: json.updated_at,
  };
};

export const syncWithGist = async (gistConfig, localData) => {
  const { token, gistId } = gistConfig || {};
  if (!token) {
    throw new Error('GitHub 토큰이 설정되지 않았습니다.');
  }

  // First push: create secret gist automatically if gistId not provided
  if (!gistId) {
    const pushed = await pushToGist(gistConfig, localData);
    return {
      mode: 'created',
      gistId: pushed.gistId,
      htmlUrl: pushed.htmlUrl,
      data: normalizeData(localData),
    };
  }

  const pulled = await pullFromGist(gistConfig);
  const merged = mergeDatasets(localData, pulled.data);
  const pushed = await pushToGist({ ...gistConfig, gistId }, merged);
  return {
    mode: 'synced',
    gistId: pushed.gistId,
    htmlUrl: pushed.htmlUrl,
    data: merged,
  };
};
