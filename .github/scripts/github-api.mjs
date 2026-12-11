/** 创建只读 GitHub REST 客户端，统一仓库前缀、鉴权、超时与错误格式。 */
export function createGitHubGet({ repository, token, apiUrl = 'https://api.github.com', apiVersion, request = fetch }) {
  return async (endpoint) => {
    const headers = { authorization: `Bearer ${token}`, accept: 'application/vnd.github+json' }
    if (apiVersion) {
      headers['x-github-api-version'] = apiVersion
    }
    const response = await request(`${apiUrl}/repos/${repository}${endpoint}`, { headers, signal: AbortSignal.timeout(30_000) })
    if (!response.ok) {
      throw new Error(`GitHub API ${response.status}: ${endpoint}`)
    }
    return response.json()
  }
}
