// api/shops/current.js
// Returns the authenticated admin's current shop and membership role.
// Uses server-side PocketBase access so browser-side list rules cannot
// confuse a hidden membership with an account that has no shop.

const PB_URL = process.env.PB_URL || 'https://fieldtrack-kenya.fly.dev'

const json = (res, status, body) => res.status(status).json(body)

async function readBody(response) {
  const text = await response.text()
  if (!text) return {}

  try {
    return JSON.parse(text)
  } catch {
    return {}
  }
}

async function authenticateCaller(req) {
  const header = String(req.headers?.authorization || '')
  const match = header.match(/^Bearer\s+(.+)$/i)

  if (!match) return null

  const response = await fetch(
    `${PB_URL}/api/collections/bs_admins/auth-refresh`,
    {
      method: 'POST',
      headers: {
        Authorization: match[1].trim(),
      },
    }
  )

  const data = await readBody(response)

  if (!response.ok || !data.record?.id) return null

  return data.record
}

async function getSuperuserToken() {
  const email = process.env.PB_ADMIN_EMAIL
  const password = process.env.PB_ADMIN_PASSWORD

  if (!email || !password) {
    throw new Error('PocketBase admin credentials are not configured.')
  }

  const response = await fetch(
    `${PB_URL}/api/collections/_superusers/auth-with-password`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        identity: email,
        password,
      }),
    }
  )

  const data = await readBody(response)

  if (!response.ok || !data.token) {
    throw new Error('PocketBase admin authentication failed.')
  }

  return data.token
}

async function pocketBaseGet(token, path) {
  const response = await fetch(`${PB_URL}${path}`, {
    method: 'GET',
    headers: {
      Authorization: token,
    },
  })

  const data = await readBody(response)

  if (!response.ok) {
    const error = new Error(`PocketBase read failed (${response.status}).`)
    error.status = response.status
    throw error
  }

  return data
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'private, no-store, max-age=0')

  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET')
    return json(res, 405, { error: 'Method not allowed' })
  }

  try {
    // 1. Authenticate the browser's admin session.
    const caller = await authenticateCaller(req)

    if (!caller) {
      return json(res, 401, {
        ok: false,
        error: 'Your session has expired. Please sign in again.',
      })
    }

    if (caller.is_active === false) {
      return json(res, 403, {
        ok: false,
        error: 'This account is inactive.',
      })
    }

    // 2. Use server-side access to inspect all memberships.
    const token = await getSuperuserToken()

    const filter = encodeURIComponent(
      `admin_id="${caller.id}"`
    )

    const result = await pocketBaseGet(
      token,
      `/api/collections/bs_shop_admins/records?filter=${filter}&perPage=2&fields=id,shop_id,role`
    )

    const memberships = result.items || []
    const total = Number(result.totalItems) || memberships.length

    // 3. Confirmed absence is different from a failed lookup.
    if (total === 0) {
      return json(res, 200, {
        ok: true,
        status: 'no_shop',
        shop: null,
        role: null,
      })
    }

    // 4. Multiple memberships need investigation.
    if (total > 1 || memberships.length !== 1) {
      return json(res, 409, {
        ok: false,
        error: 'Multiple shop memberships were found. Please contact support.',
      })
    }

    const membership = memberships[0]

    if (!membership.shop_id) {
      throw new Error('The membership has no associated shop.')
    }

    // 5. Retrieve the associated shop.
    const shop = await pocketBaseGet(
      token,
      `/api/collections/bs_shops/records/${encodeURIComponent(membership.shop_id)}`
    )

    if (!shop?.id) {
      throw new Error('The membership references a missing shop.')
    }

    return json(res, 200, {
      ok: true,
      status: 'found',
      shop,
      role: membership.role || 'owner',
    })

  } catch (error) {
    console.error(
      '[shops/current] failed:',
      error?.message || error
    )

    // A failure must never be interpreted as an account with no shop.
    return json(res, 500, {
      ok: false,
      error: 'We could not verify your shop. Please try again.',
    })
  }
}
