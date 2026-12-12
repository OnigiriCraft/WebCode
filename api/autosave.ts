import mysql from 'mysql2/promise'

interface IncomingRequest {
  method?: string
  query?: Record<string, string | string[] | undefined>
  body?: {
    workspaceKey?: unknown
    filePath?: unknown
    content?: unknown
  }
}

interface ServerResponse {
  status: (code: number) => ServerResponse
  json: (payload: unknown) => void
}

let cachedPool: mysql.Pool | null = null

function getPool(): mysql.Pool {
  if (!cachedPool) {
    cachedPool = mysql.createPool({
      host: process.env.MYSQL_HOST || '127.0.0.1',
      port: Number(process.env.MYSQL_PORT || 3306),
      user: process.env.MYSQL_USER || 'root',
      password: process.env.MYSQL_PASSWORD || '',
      database: process.env.MYSQL_DATABASE || 'webcode_db',
      waitForConnections: true,
      connectionLimit: 5
    })
  }
  return cachedPool
}

export default async function handler(req: IncomingRequest, res: ServerResponse): Promise<void> {
  const method = req.method || 'GET'

  if (method === 'GET') {
    const rawWorkspace = req.query?.workspaceKey
    const workspaceKey = Array.isArray(rawWorkspace) ? rawWorkspace[0] : rawWorkspace

    if (!workspaceKey || !workspaceKey.trim()) {
      res.status(400).json({ ok: false, message: 'workspaceKey is required' })
      return
    }

    try {
      const pool = getPool()
      const [rows] = await pool.query<mysql.RowDataPacket[]>(
        'SELECT file_path, content, updated_at FROM editor_files WHERE workspace_key = ? ORDER BY updated_at DESC',
        [workspaceKey.trim()]
      )
      res.status(200).json({ ok: true, files: rows })
    } catch (err) {
      res.status(500).json({
        ok: false,
        message: err instanceof Error ? err.message : 'MySQL query failed'
      })
    }
    return
  }

  if (method === 'POST') {
    const body = req.body ?? {}
    const workspaceKey = typeof body.workspaceKey === 'string' ? body.workspaceKey.trim() : ''
    const filePath = typeof body.filePath === 'string' ? body.filePath.trim() : ''
    const content = typeof body.content === 'string' ? body.content : null

    if (!workspaceKey || !filePath || content === null) {
      res.status(400).json({ ok: false, message: 'Invalid autosave payload' })
      return
    }

    try {
      const pool = getPool()
      await pool.execute(
        `INSERT INTO editor_files (workspace_key, file_path, content)
         VALUES (?, ?, ?)
         ON DUPLICATE KEY UPDATE
           content = VALUES(content),
           updated_at = CURRENT_TIMESTAMP(3)`,
        [workspaceKey, filePath, content]
      )
      res.status(200).json({ ok: true, savedAt: new Date().toISOString() })
    } catch (err) {
      res.status(500).json({
        ok: false,
        message: err instanceof Error ? err.message : 'MySQL upsert failed'
      })
    }
    return
  }

  res.status(405).json({ ok: false, message: 'Method not allowed' })
}
