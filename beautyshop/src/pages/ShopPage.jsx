import { useEffect, useState, useRef } from 'react'
import { useParams, useSearchParams } from 'react-router-dom'
import { pickPreset } from '../lib/shopPresets'
import pb, { C, PB_URL } from '../lib/pb'
import { fetchPublicShop, fetchCatalog } from '../lib/publicShop'
import { computeIsLocked } from '../context/AuthContext'
import { r2 } from '../lib/utils'

// â”€â”€â”€ helpers â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
const CAT_EMOJI = {
  hair: 'ðŸ’‡', nails: 'ðŸ’…', skin: 'âœ¨', body: 'ðŸ’†',
  lashes: 'ðŸ‘ï¸', makeup: 'ðŸ’„', repairs: 'ðŸ”§',
  electronics: 'ðŸ”Œ', retail: 'ðŸ›’', food: 'ðŸ½ï¸', other: 'ðŸŒ¸',
}
const getCatEmoji = (cat) => CAT_EMOJI[cat] || 'âœ¨'

// Staff avatar fallback â€” deterministic color + initials when no photo exists.
// If a `photo` file field is ever added to bs_staff, the render code below
// already checks for it first and will use it automatically.
const AVATAR_PALETTE = ['#c8456a', '#8b2550', '#d97706', '#059669', '#3b82f6', '#7c3aed']
function getInitials(name) {
  if (!name) return '?'
  const parts = name.trim().split(/\s+/)
  return (parts[0]?.[0] || '') + (parts[1]?.[0] || '')
}
function getAvatarColor(name) {
  if (!name) return AVATAR_PALETTE[0]
  let hash = 0
  for (let i = 0; i < name.length; i++) hash = (hash * 31 + name.charCodeAt(i)) >>> 0
  return AVATAR_PALETTE[hash % AVATAR_PALETTE.length]
}
const RATING_LABELS = { 1: 'ðŸ˜ž Poor', 2: 'ðŸ˜ Fair', 3: 'ðŸ™‚ Good', 4: 'ðŸ˜ƒ Very Good', 5: 'ðŸ¤© Excellent' }

const STAFF_ROLE_LABEL = {
  stylist: 'Stylist', nail_tech: 'Nail Technician', skin_therapist: 'Skin Therapist',
  lash_tech: 'Lash Technician', receptionist: 'Receptionist', manager: 'Manager', cashier: 'Cashier',
}

function fmtPrice(n, currency) {
  const amount = Number(n)
  switch ((currency || 'KES').toUpperCase()) {
    case 'USD': return `$${amount.toLocaleString('en-US')}`
    case 'GBP': return `Â£${amount.toLocaleString('en-GB')}`
    case 'EUR': return `â‚¬${amount.toLocaleString()}`
    default:    return `KES ${amount.toLocaleString('en-KE')}`
  }
}

const DAYS = ['Mon','Tue','Wed','Thu','Fri','Sat','Sun']

function getOpenStatus(businessHours) {
  if (!businessHours || typeof businessHours !== 'object') return null
  const now    = new Date()
  const dowJS  = now.getDay()                          // 0=Sun
  const dayKey = DAYS[dowJS === 0 ? 6 : dowJS - 1]
  const hrs    = businessHours[dayKey]
  if (!hrs || hrs.closed) {
    return { open: false, label: 'Closed today', nextOpen: getNextOpen(businessHours, dowJS) }
  }
  const [oh, om] = (hrs.open  || '08:00').split(':').map(Number)
  const [ch, cm] = (hrs.close || '18:00').split(':').map(Number)
  const nowM   = now.getHours() * 60 + now.getMinutes()
  const openM  = oh * 60 + om
  const closeM = ch * 60 + cm
  if (nowM < openM)  return { open: false, label: `Opens at ${hrs.open}`,  nextOpen: null }
  if (nowM >= closeM) return { open: false, label: `Closed Â· Was open until ${hrs.close}`, nextOpen: getNextOpen(businessHours, dowJS) }
  const left = closeM - nowM
  return { open: true, label: `Open now Â· Closes ${hrs.close}${left <= 60 ? ` (${left}m left)` : ''}`, nextOpen: null }
}

function getNextOpen(bh, todayDow) {
  for (let i = 1; i <= 7; i++) {
    const idx = (todayDow + i) % 7
    const key = DAYS[idx === 0 ? 6 : idx - 1]
    const hrs = bh[key]
    if (hrs && !hrs.closed) return `${key} ${hrs.open}`
  }
  return null
}

function toWaPhone(phone) {
  if (!phone) return ''
  let p = phone.replace(/[^\d+]/g, '')
  if (p.startsWith('+')) p = p.slice(1)
  if (p.startsWith('0')) p = '254' + p.slice(1)
  if (!p.startsWith('254') && p.length === 9) p = '254' + p
  return p
}

// â”€â”€â”€ mini cart logic â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
function buildWhatsAppOrder(cart, shop, bookingUrl, note) {
  const lines = cart.map(i => `â€¢ ${i.name} x${i.qty} â€” ${fmtPrice(i.price_kes * i.qty, shop.currency)}`)
  const total = cart.reduce((s, i) => s + i.price_kes * i.qty, 0)
  return [
    `ðŸ›ï¸ *Order from ${shop.name}*`,
    ``,
    ...lines,
    ``,
    `*Total: ${fmtPrice(total, shop.currency)}*`,
    ``,
    ...(note && note.trim() ? ['*Note:* ' + note.trim().slice(0, 300), ''] : []),
    `Please confirm availability and payment details.`,
    ``,
    `_Sent via ${shop.name}'s online store Â· ${bookingUrl}_`,
  ].join('\n')
}

// â”€â”€â”€ skeleton loader â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
function Ico({ n, s = 16, c = 'currentColor' }) {
  const P = {
    pin: <><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/></>,
    search: <><circle cx="11" cy="11" r="8"/><path d="m21 21-4.35-4.35"/></>,
    share: <><path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8"/><path d="m16 6-4-4-4 4"/><path d="M12 2v13"/></>,
    link: <><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></>,
    clock: <><circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/></>,
    globe: <><circle cx="12" cy="12" r="10"/><path d="M2 12h20"/><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/></>,
    chat: <path d="M21 11.5a8.4 8.4 0 0 1-9 8.4 8.5 8.5 0 0 1-3.8-.9L3 21l1.9-5.2A8.4 8.4 0 0 1 3 11.5 8.5 8.5 0 0 1 12 3a8.5 8.5 0 0 1 9 8.5z"/>,
    bag: <><path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"/><path d="M3 6h18"/><path d="M16 10a4 4 0 0 1-8 0"/></>,
    cart: <><circle cx="9" cy="21" r="1"/><circle cx="20" cy="21" r="1"/><path d="M1 1h4l2.7 13.4a2 2 0 0 0 2 1.6h9.7a2 2 0 0 0 2-1.6L23 6H6"/></>,
    image: <><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="m21 15-5-5L5 21"/></>,
    info: <><circle cx="12" cy="12" r="10"/><path d="M12 16v-4"/><path d="M12 8h.01"/></>,
    tag: <><path d="M20.6 13.4 13.4 20.6a2 2 0 0 1-2.8 0L2 12V2h10l8.6 8.6a2 2 0 0 1 0 2.8z"/><path d="M7 7h.01"/></>,
    insta: <><rect x="2" y="2" width="20" height="20" rx="5"/><circle cx="12" cy="12" r="4"/><path d="M17.5 6.5h.01"/></>,
  }
  return <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke={c} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ display: 'inline-block', verticalAlign: 'middle', flexShrink: 0 }}>{P[n]}</svg>
}
function heroPat(key) {
  const dots = { img: 'radial-gradient(circle, rgba(255,255,255,.16) 1.5px, transparent 1.6px)', size: '22px 22px' }
  const stripes = { img: 'repeating-linear-gradient(45deg, rgba(255,255,255,.08) 0 2px, transparent 2px 18px)', size: 'auto' }
  const fine = { img: 'repeating-linear-gradient(135deg, rgba(255,255,255,.06) 0 1px, transparent 1px 26px)', size: 'auto' }
  const big = { img: 'repeating-linear-gradient(0deg, rgba(255,255,255,.09) 0 1px, transparent 1px 64px), repeating-linear-gradient(90deg, rgba(255,255,255,.09) 0 1px, transparent 1px 64px)', size: 'auto' }
  const grid = { img: 'repeating-linear-gradient(0deg, rgba(255,255,255,.08) 0 1px, transparent 1px 44px), repeating-linear-gradient(90deg, rgba(255,255,255,.08) 0 1px, transparent 1px 44px)', size: 'auto' }
  const m = { salon: dots, beauty: dots, pharmacy: dots, restaurant: stripes, agrovet: stripes, boutique: fine, hardware: big }
  return m[key] || grid
}
function Skeleton({ w = '100%', h = 16, r = 8, mb = 0 }) {
  return (
    <div style={{
      width: w, height: h, borderRadius: r, marginBottom: mb,
      background: 'linear-gradient(90deg,#D5DEDA 25%,#E4EEEA 50%,#D5DEDA 75%)',
      backgroundSize: '200% 100%',
      animation: 'shimmer 1.4s infinite',
    }} />
  )
}

// â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
export default function ShopPage() {
  const { slug } = useParams()

  const [shop,       setShop]       = useState(null)
  const [services,   setServices]   = useState([])
  const [products,   setProducts]   = useState([])
   const [staff,      setStaff]      = useState([])
  const [reviews,    setReviews]    = useState([])
  const [gallery,    setGallery]    = useState([])
  const [galleryHearts, setGalleryHearts] = useState({})
  const [beforeAfterPos, setBeforeAfterPos] = useState({})
  const [galleryCatFilter, setGalleryCatFilter] = useState('')
  const [galleryModal, setGalleryModal] = useState(null)
  const [loading,    setLoading]    = useState(true)
  const [notFound,   setNotFound]   = useState(false)
  const [loadError, setLoadError] = useState(false)
  const [tab,        setTab]        = useState('services') // services | products | about | hours
  const [cart,       setCart]       = useState([])
  const [cartOpen,   setCartOpen]   = useState(false)
  const [orderNote, setOrderNote] = useState('')
  const [productSearch,    setProductSearch]    = useState('')
  const [productCatFilter, setProductCatFilter] = useState('')
  const [productSort, setProductSort] = useState('default')
  const [maxPrice, setMaxPrice] = useState('')
  const [serviceSearch,    setServiceSearch]    = useState('')
  const [serviceCatFilter, setServiceCatFilter] = useState('')
  const [copied,     setCopied]     = useState(false)
   const [imgModal,   setImgModal]   = useState(null)   // full-screen product image
  const [reviewModalOpen, setReviewModalOpen] = useState(false)
  const [reviewForm, setReviewForm] = useState({ customer_name: '', rating: 5, review_text: '' })
  const [savingReview, setSavingReview] = useState(false)
 const [reviewSubmitted, setReviewSubmitted] = useState(false)
  const [hoverRating, setHoverRating] = useState(0)
  const [reviewNudgeUrl, setReviewNudgeUrl] = useState(null)
  const [searchParams, setSearchParams] = useSearchParams()
  const urlInitDone = useRef(false)
  const heroRef = useRef(null)

  useEffect(() => {
    const load = async () => {
      let gotShop = false
      try {
        const shopRes = await fetchPublicShop({ slug })
        setShop(shopRes); gotShop = true
        const catalogP = fetchCatalog(slug)
        const [svcs, prods, staffList, reviewsList, galleryItems] = await Promise.all([
          catalogP.then(c => c.services || []),
          catalogP.then(c => c.products),
          catalogP.then(c => c.staff).catch(() => []),
          pb.collection('bs_reviews').getList(1, 50, {
            filter: `shop_id="${shopRes.id}" && is_approved=true`,
            sort: '-created', '$autoCancel': false,
          }).then(r => r.items).catch(() => []),
          pb.collection('bs_gallery').getList(1, 200, {
            filter: `shop_id="${shopRes.id}"`,
            sort: 'sort_order,created', '$autoCancel': false,
          }).then(r => r.items).catch(() => []),
        ])
        setServices(svcs)
        setProducts(prods)
        setStaff(staffList)
        setReviews(reviewsList)
        setGallery(galleryItems)
      } catch {
        if (gotShop || (typeof navigator !== 'undefined' && navigator.onLine === false)) setLoadError(true)
        else setNotFound(true)
      } finally {
        setLoading(false)
      }
    }
    load()
  }, [slug])

  // â”€â”€ SEO meta tags (og:*, twitter:*) â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  // Injects/updates document.title and social-preview meta tags once shop
  // data is loaded, so WhatsApp/Twitter/Facebook link previews show the
  // shop name, tagline and cover photo instead of a blank link. Cleans up
  // (restores previous title, removes tags it created) on unmount.
  useEffect(() => {
    if (!shop) return
    const prevTitle = document.title
    document.title = shop.tagline ? `${shop.name} Â· ${shop.tagline}` : (shop.name || prevTitle)

    const seoImage = shop.cover_image
      ? `${PB_URL}/api/files/${shop.collectionId}/${shop.id}/${shop.cover_image}?thumb=1200x630`
      : (shop.logo ? `${PB_URL}/api/files/${shop.collectionId}/${shop.id}/${shop.logo}?thumb=800x800` : '')
    const seoDescription = shop.tagline || shop.about_text || `Book appointments and shop with ${shop.name} online.`
    const seoUrl = window.location.href

    const metaTags = [
      { attr: 'property', key: 'og:title',       content: shop.name },
      { attr: 'property', key: 'og:description', content: seoDescription },
      { attr: 'property', key: 'og:image',       content: seoImage },
      { attr: 'property', key: 'og:url',         content: seoUrl },
      { attr: 'property', key: 'og:type',        content: 'website' },
      { attr: 'name',     key: 'twitter:card',        content: 'summary_large_image' },
      { attr: 'name',     key: 'twitter:title',       content: shop.name },
      { attr: 'name',     key: 'twitter:description', content: seoDescription },
      { attr: 'name',     key: 'twitter:image',       content: seoImage },
    ]

    const createdTags = []
    metaTags.forEach(({ attr, key, content }) => {
      if (!content) return
      let tag = document.querySelector(`meta[${attr}="${key}"]`)
      if (!tag) {
        tag = document.createElement('meta')
        tag.setAttribute(attr, key)
        document.head.appendChild(tag)
        createdTags.push(tag)
      }
      tag.setAttribute('content', content)
    })

    return () => {
      document.title = prevTitle
      createdTags.forEach(tag => tag.remove())
    }
  }, [shop])

  // â”€â”€ URL deep-linking (tab + category) â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  // Restores tab/category from the URL once shop data has loaded â€” lets a
  // category or tab be bookmarked/shared directly (?tab=products&cat=hair)
  useEffect(() => {
    if (urlInitDone.current || !shop) return
    urlInitDone.current = true
    const urlTab = searchParams.get('tab')
    const urlCat = searchParams.get('cat')
    if (urlTab && ['services', 'products', 'about', 'hours'].includes(urlTab)) {
      setTab(urlTab)
      if (urlCat) {
        if (urlTab === 'services') setServiceCatFilter(urlCat)
        if (urlTab === 'products') setProductCatFilter(urlCat)
      }
    }
  }, [shop, searchParams])

  // Retail shops (products, no services) open on the Shop tab unless the link names a tab
  useEffect(() => {
    if (loading) return
    if (searchParams.get('tab')) return
    if (services.length === 0 && products.length > 0) setTab('products')
  }, [loading])

  const goTab = (key) => {
    setTab(key)
    setSearchParams(prev => {
      const next = new URLSearchParams(prev)
      next.set('tab', key)
      next.delete('cat')
      return next
    }, { replace: true })
  }
  const setServiceCat = (cat) => {
    setServiceCatFilter(cat)
    setSearchParams(prev => {
      const next = new URLSearchParams(prev)
      next.set('tab', 'services')
      if (cat) next.set('cat', cat); else next.delete('cat')
      return next
    }, { replace: true })
  }
  const setProductCat = (cat) => {
    setProductCatFilter(cat)
    setSearchParams(prev => {
      const next = new URLSearchParams(prev)
      next.set('tab', 'products')
      if (cat) next.set('cat', cat); else next.delete('cat')
      return next
    }, { replace: true })
  }

  // â”€â”€ item detail view (services + products) â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  const resolveCategoryName = (p) => {
    const exp = p.expand?.category_id
    if (!exp) return null
    return Array.isArray(exp) ? (exp[0]?.name || null) : (exp.name || null)
  }
  const [detailItem, setDetailItem] = useState(null) // { type: 'service'|'product', id }
  const detailInitDone = useRef(false)

  useEffect(() => {
    if (detailInitDone.current || !shop) return
    if (services.length === 0 && products.length === 0) return
    detailInitDone.current = true
    const itemId   = searchParams.get('item')
    const itemType = searchParams.get('type')
    if (itemId && (itemType === 'service' || itemType === 'product')) {
      setDetailItem({ type: itemType, id: itemId })
    }
  }, [shop, services, products, searchParams])

  const openDetail = (type, item) => {
    setDetailItem({ type, id: item.id })
    setSearchParams(prev => {
      const next = new URLSearchParams(prev)
      next.set('item', item.id)
      next.set('type', type)
      return next
    }, { replace: false })
  }
  const closeDetail = () => {
    setDetailItem(null)
    setSearchParams(prev => {
      const next = new URLSearchParams(prev)
      next.delete('item')
      next.delete('type')
      return next
    }, { replace: false })
  }

  const detailService = detailItem?.type === 'service' ? services.find(s => s.id === detailItem.id) : null
  const detailProduct = detailItem?.type === 'product' ? products.find(p => p.id === detailItem.id) : null

  const relatedServices = detailService
    ? services.filter(s => s.id !== detailService.id && (s.category || 'other') === (detailService.category || 'other')).slice(0, 4)
    : []
  const relatedProducts = detailProduct
    ? products.filter(p => p.id !== detailProduct.id && (resolveCategoryName(p) || 'Uncategorized') === (resolveCategoryName(detailProduct) || 'Uncategorized')).slice(0, 4)
    : []

  // â”€â”€ cart helpers â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  const addToCart = (product) => {
    setCart(prev => {
      const existing = prev.find(i => i.id === product.id)
      if (existing) return prev.map(i => i.id === product.id ? { ...i, qty: Math.min(i.qty + 1, (i.track_inventory && i.stock_qty != null && Number(i.stock_qty) >= 1) ? Number(i.stock_qty) : Infinity) } : i)
      return [...prev, { ...product, qty: 1 }]
    })
    setCartOpen(true)
  }
  const removeFromCart = (id) => setCart(prev => prev.filter(i => i.id !== id))
  const updateQty = (id, delta) => setCart(prev =>
    prev.map(i => i.id === id ? { ...i, qty: Math.min(Math.max(1, i.qty + delta), (i.track_inventory && i.stock_qty != null && Number(i.stock_qty) >= 1) ? Number(i.stock_qty) : Infinity) } : i)
  )
  const cartTotal  = cart.reduce((s, i) => s + i.price_kes * i.qty, 0)
  const cartCount  = cart.reduce((s, i) => s + i.qty, 0)

  const sortAndCap = (arr) => {
    let a = arr.filter(p => !maxPrice || Number(p.price_kes) <= Number(maxPrice))
    if (productSort === 'low') a = [...a].sort((x, y) => Number(x.price_kes) - Number(y.price_kes))
    else if (productSort === 'high') a = [...a].sort((x, y) => Number(y.price_kes) - Number(x.price_kes))
    else if (productSort === 'name') a = [...a].sort((x, y) => String(x.name || '').localeCompare(String(y.name || '')))
    return a
  }
  const productCategories = [...new Set(products.map(p => resolveCategoryName(p) || 'Uncategorized'))]
  const filteredProducts = sortAndCap(products).filter(p => {
    const matchSearch = !productSearch || p.name?.toLowerCase().includes(productSearch.toLowerCase()) || (p.brand || '').toLowerCase().includes(productSearch.toLowerCase())
    const pCat = resolveCategoryName(p) || 'Uncategorized'
    const matchCat = !productCatFilter || pCat === productCatFilter
    return matchSearch && matchCat
  })

  // â”€â”€ html2canvas story card share â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  const [sharing,    setSharing]    = useState(false)
  const storyCardRef = useRef(null)
  const [downloadingPriceList, setDownloadingPriceList] = useState(false)
  const priceListRef = useRef(null)

  useEffect(() => {
    if (document.getElementById('html2canvas-cdn')) return
    const s = document.createElement('script')
    s.id  = 'html2canvas-cdn'
    s.src = 'https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js'
    s.async = true
    document.head.appendChild(s)
  }, [])

  const shareStoryCard = async () => {
    if (sharing) return
    setSharing(true)
    try {
      const h2c = window.html2canvas
      if (!h2c) { alert('Share card loading, please try again in a moment.'); setSharing(false); return }
      const node = storyCardRef.current
      if (!node) { setSharing(false); return }
      node.style.display = 'flex'
      await new Promise(r => setTimeout(r, 80)) // let fonts paint
      const canvas = await h2c(node, { scale: 2, useCORS: true, allowTaint: true, backgroundColor: null })
      node.style.display = 'none'
      canvas.toBlob(async (blob) => {
        const file = new File([blob], `${shop?.slug || 'shop'}-share.png`, { type: 'image/png' })
        if (navigator.share && navigator.canShare?.({ files: [file] })) {
          await navigator.share({ files: [file], title: shop?.name, text: shop?.tagline || '' }).catch(() => {})
        } else {
          const url = URL.createObjectURL(blob)
          const a   = document.createElement('a')
          a.href = url; a.download = file.name; a.click()
          setTimeout(() => URL.revokeObjectURL(url), 3000)
        }
        setSharing(false)
      }, 'image/png')
    } catch (err) {
      console.error('Share card error:', err)
      setSharing(false)
    }
  }

  // â”€â”€ html2canvas price list download â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  const downloadPriceList = async () => {
    if (downloadingPriceList) return
    setDownloadingPriceList(true)
    // Safety net: if anything hangs silently, the button un-stucks itself after 10s
    const safetyTimeout = setTimeout(() => {
      console.warn('Price list: timed out after 10s, resetting button')
      setDownloadingPriceList(false)
    }, 10000)
    try {
      console.log('Price list: step 1 â€” checking html2canvas')
      const h2c = window.html2canvas
      if (!h2c) { clearTimeout(safetyTimeout); alert('Price list loading, please try again in a moment.'); setDownloadingPriceList(false); return }
      const node = priceListRef.current
      if (!node) { clearTimeout(safetyTimeout); setDownloadingPriceList(false); return }
      console.log('Price list: step 2 â€” node found, making visible')
      node.style.display = 'flex'
      await new Promise(r => setTimeout(r, 80)) // let fonts paint
      console.log('Price list: step 3 â€” calling html2canvas')
      const canvas = await h2c(node, { scale: 2, useCORS: true, allowTaint: true, backgroundColor: '#ffffff' })
      console.log('Price list: step 4 â€” canvas captured', canvas.width, canvas.height)
      node.style.display = 'none'
      canvas.toBlob((blob) => {
        console.log('Price list: step 5 â€” blob created', blob?.size)
        try {
          const url = URL.createObjectURL(blob)
          const a   = document.createElement('a')
          a.href = url; a.download = `${shop?.slug || 'shop'}-price-list.png`; a.click()
          setTimeout(() => URL.revokeObjectURL(url), 3000)
          console.log('Price list: step 6 â€” download triggered')
        } catch (blobErr) {
          console.error('Price list: blob handling error', blobErr)
        }
        clearTimeout(safetyTimeout)
        setDownloadingPriceList(false)
      }, 'image/png')
    } catch (err) {
      console.error('Price list error:', err)
      clearTimeout(safetyTimeout)
      setDownloadingPriceList(false)
    }
  }

  // â”€â”€ scroll-reveal â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  const revealRef = useRef(null)
  useEffect(() => {
    // Small delay lets React commit the new tab's DOM before we query it
    const tid = setTimeout(() => {
      if (revealRef.current) revealRef.current.disconnect()
      const observer = new IntersectionObserver(
        (entries) => entries.forEach(e => {
          if (e.isIntersecting) { e.target.classList.add('revealed'); observer.unobserve(e.target) }
        }),
        { threshold: 0.08 }
      )
      revealRef.current = observer
      document.querySelectorAll('.reveal:not(.revealed)').forEach(el => observer.observe(el))
    }, 60)
    return () => { clearTimeout(tid); revealRef.current?.disconnect() }
  }, [tab, loading])

 const shareShopLink = () => {
    const url = window.location.href
    if (navigator.share) {
      navigator.share({ title: shop?.name, url }).catch(() => {})
    } else {
      navigator.clipboard.writeText(url).then(() => { setCopied(true); setTimeout(() => setCopied(false), 2000) })
    }
  }

  const submitReview = async (e) => {
    e.preventDefault()
    if (savingReview) return
    if (!reviewForm.customer_name.trim() || !reviewForm.review_text.trim()) return
    setSavingReview(true)
    try {
      const name   = reviewForm.customer_name.trim()
      const rating = reviewForm.rating
      const text   = reviewForm.review_text.trim()
      await pb.collection('bs_reviews').create({
        shop_id: shop.id,
        customer_name: name,
        rating,
        review_text: text,
        is_approved: false,
      })
      // G3-style WhatsApp nudge â€” opens immediately so the owner finds out
      // about a new pending review without relying on the sidebar badge.
      // Silent no-op if the shop has no phone number on file. Fallback
      // button shown in the success screen below in case a popup blocker
      // suppresses the auto-open (same precedent as BookingPage Step 4).
      const ownerWaPhone = toWaPhone(shop.phone)
      if (ownerWaPhone) {
        const nudgeMsg = [
          `â­ *New review on your shop page!*`,
          ``,
          `${name} left a ${rating}-star review:`,
          `"${text.length > 120 ? text.slice(0, 120) + 'â€¦' : text}"`,
          ``,
          `Open Reviews in your dashboard to approve and reply.`,
          ``,
          `_${shop.name} Â· Powered by SalesTrack_`,
        ].join('\n')
        const url = `https://wa.me/${ownerWaPhone}?text=${encodeURIComponent(nudgeMsg)}`
        setReviewNudgeUrl(url)
        window.open(url, '_blank')
      } else {
        setReviewNudgeUrl(null)
      }
      setReviewSubmitted(true)
      setReviewForm({ customer_name: '', rating: 5, review_text: '' })
      setTimeout(() => { setReviewModalOpen(false); setReviewSubmitted(false); setReviewNudgeUrl(null) }, 2200)
    } catch (err) {
      console.error('Review submit error:', err)
      alert('Could not submit your review â€” please try again.')
    } finally {
      setSavingReview(false)
    }
  }

  // â”€â”€ loading skeleton â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  if (loading) return (
    <div style={{ minHeight: '100vh', background: '#FAFAF8', fontFamily: 'Nunito,sans-serif' }}>
      <style>{`@keyframes shimmer{0%{background-position:200% 0}100%{background-position:-200% 0}}`}</style>
      <div style={{ height: 220, background: 'linear-gradient(90deg,#D5DEDA 25%,#E4EEEA 50%,#D5DEDA 75%)', backgroundSize: '200% 100%', animation: 'shimmer 1.4s infinite' }} />
      <div style={{ maxWidth: 640, margin: '0 auto', padding: '24px 16px' }}>
        <div style={{ display: 'flex', gap: 14, marginBottom: 24, alignItems: 'center' }}>
          <Skeleton w={72} h={72} r={36} />
          <div style={{ flex: 1 }}>
            <Skeleton h={22} mb={8} />
            <Skeleton h={14} w="60%" />
          </div>
        </div>
        {[1,2,3,4].map(i => <Skeleton key={i} h={72} r={14} mb={12} />)}
      </div>
    </div>
  )

  if (loadError) return (
    <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#FAFAF8', padding: 24, textAlign: 'center', fontFamily: 'Nunito,sans-serif' }}>
      <div style={{ maxWidth: 340 }}>
        <div style={{ marginBottom: 12 }}><Ico n="info" s={40} c="#52635E" /></div>
        <h2 style={{ fontFamily: 'Playfair Display,serif', color: '#10201C', margin: '0 0 8px' }}>We could not load this shop</h2>
        <p style={{ color: '#52635E', margin: '0 0 18px', fontSize: 14 }}>Check your connection and try again.</p>
        <button onClick={() => window.location.reload()} style={{ padding: '12px 26px', borderRadius: 12, border: 'none', background: '#0B3B32', color: '#fff', fontWeight: 700, fontSize: 14, cursor: 'pointer', fontFamily: 'Nunito,sans-serif' }}>Try again</button>
      </div>
    </div>
  )

  if (notFound) return (
    <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#FAFAF8', fontFamily: 'Nunito,sans-serif', padding: 24 }}>
      <div style={{ textAlign: 'center' }}>
        <div style={{ fontSize: 64, marginBottom: 16 }}>ðŸ”</div>
        <h2 style={{ fontFamily: 'Playfair Display,serif', color: '#10201C', margin: '0 0 8px' }}>Shop not found</h2>
        <p style={{ color: '#52635E', margin: 0 }}>This link may be incorrect or the shop may have moved.</p>
      </div>
    </div>
  )

  // AUTOLOCK â€” public shop page must respect the same lock state as the
  // owner-facing app. See computeIsLocked() in AuthContext.jsx for the rule.
  if (computeIsLocked(shop)) return (
    <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#FAFAF8', fontFamily: 'Nunito,sans-serif', padding: 24 }}>
      <div style={{ textAlign: 'center', maxWidth: 360 }}>
        <div style={{ fontSize: 56, marginBottom: 16 }}>ðŸ›ï¸</div>
        <h2 style={{ fontFamily: 'Playfair Display,serif', color: '#10201C', margin: '0 0 8px' }}>This shop's page is temporarily unavailable</h2>
        <p style={{ color: '#52635E', margin: 0 }}>Please check back soon, or contact the business directly if you need to reach them.</p>
      </div>
    </div>
  )

  const sectorPreset = pickPreset(shop.business_type, searchParams.get('preview'))
  const brand      = sectorPreset.isPreview ? sectorPreset.accent : (shop.brand_color || '#0B3B32')
  const brandDark  = brand            // used for darken where needed
  const logoUrl    = shop.logo
    ? `${PB_URL}/api/files/${shop.collectionId}/${shop.id}/${shop.logo}?thumb=400x400`
    : null
  const coverUrl   = shop.cover_image
    ? `${PB_URL}/api/files/${shop.collectionId}/${shop.id}/${shop.cover_image}?thumb=1200x400`
    : null
  const bookingUrl = `${window.location.origin}/book/${shop.slug}`
  const shopUrl    = window.location.href
  const waPhone    = toWaPhone(shop.phone)
  const openStatus = getOpenStatus(shop.business_hours)
  const mapQuery   = encodeURIComponent(shop.address || shop.name)

  const serviceCategories = [...new Set(services.map(s => s.category || 'other'))]
  const filteredServices = services.filter(s => {
    const matchSearch = !serviceSearch || s.name?.toLowerCase().includes(serviceSearch.toLowerCase())
    const matchCat = !serviceCatFilter || (s.category || 'other') === serviceCatFilter
    return matchSearch && matchCat
  })
  const groupedServices = filteredServices.reduce((acc, svc) => {
    const cat = svc.category || 'other'
    if (!acc[cat]) acc[cat] = []
    acc[cat].push(svc)
    return acc
  }, {})

  const hasProducts = products.length > 0
  const canBook = services.length > 0
  const hasAbout    = !!(shop.about_text || shop.founded_year || staff.length > 0 || reviews.length > 0)
  const hasHours    = !!(shop.business_hours && Object.keys(shop.business_hours).length > 0)

  // â”€â”€ Gallery computed values â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  const galleryImages = gallery.flatMap(item =>
    (item.images || []).map((filename, idx) => ({
      id: `${item.id}-${filename}`,
      url:      `${PB_URL}/api/files/${item.collectionId}/${item.id}/${filename}?thumb=800x800`,
      thumbUrl: `${PB_URL}/api/files/${item.collectionId}/${item.id}/${filename}?thumb=400x400`,
      beforeUrl: item.before_image
        ? `${PB_URL}/api/files/${item.collectionId}/${item.id}/${item.before_image}?thumb=800x800`
        : null,
      caption:     item.caption     || '',
      category:    item.category    || '',
      serviceName: item.service_name || '',
      isFeatured:  item.is_featured  || false,
      recordId:    item.id,
      isPrimary:   idx === 0,
    }))
  )

  // Featured photo first, then rest
  const sortedGalleryImages = [
    ...galleryImages.filter(g => g.isFeatured),
    ...galleryImages.filter(g => !g.isFeatured),
  ]

  const galleryCategories = [...new Set(galleryImages.map(g => g.category).filter(Boolean))]

  const filteredGallery = galleryCatFilter
    ? sortedGalleryImages.filter(g => g.category === galleryCatFilter)
    : sortedGalleryImages

  const hasGallery = galleryImages.length > 0

  const tabs = [
    (services.length > 0 || !hasProducts) && { key: 'services', label: `Services`, count: services.length },
    hasProducts && { key: 'products', label: `${sectorPreset.shopTab}`,     count: products.length },
    hasGallery  && { key: 'gallery',  label: `Gallery`,  count: galleryImages.length },
    hasAbout    && { key: 'about',    label: `About`,     count: null },
    hasHours    && { key: 'hours',    label: `Hours`,     count: null },
  ].filter(Boolean)

  // â”€â”€ render â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  return (
    <div style={{ minHeight: '100vh', background: '#FAFAF8', fontFamily: 'Nunito,sans-serif', paddingBottom: 120 }}>
      <style>{`
        @keyframes fadeUp    { from{opacity:0;transform:translateY(14px)} to{opacity:1;transform:translateY(0)} }
        @keyframes shimmer   { 0%{background-position:200% 0} 100%{background-position:-200% 0} }
        @keyframes pulse     { 0%,100%{opacity:1} 50%{opacity:.45} }
        @keyframes pulseDot  { 0%,100%{transform:scale(1);opacity:1} 50%{transform:scale(1.7);opacity:.4} }
        @keyframes slideUp   { from{transform:translateY(100%);opacity:0} to{transform:translateY(0);opacity:1} }
        @keyframes scaleIn   { from{opacity:0;transform:scale(.94)} to{opacity:1;transform:scale(1)} }
        @keyframes revealUp  { from{opacity:0;transform:translateY(22px)} to{opacity:1;transform:translateY(0)} }
        .fade-up   { animation: fadeUp  .38s ease forwards }
        .live-dot  { animation: pulseDot 1.8s ease-in-out infinite }
        .slide-up  { animation: slideUp .3s cubic-bezier(.4,0,.2,1) forwards }
        .scale-in  { animation: scaleIn .22s ease forwards }

        /* scroll-reveal â€” attached by IntersectionObserver on mount */
        .reveal { opacity:0; transform:translateY(22px); transition:opacity .48s ease, transform .48s ease; }
        .revealed { opacity:1; transform:translateY(0); }

        .svc-card  { transition: box-shadow .2s, transform .2s; }
        .svc-card:hover  { box-shadow: 0 6px 24px rgba(0,0,0,.1); transform: translateY(-2px); }
        .svc-card:active { transform: scale(1.02); }
        .prod-card { transition: box-shadow .2s, transform .2s; cursor: pointer; }
        .prod-card:hover  { box-shadow: 0 6px 24px rgba(0,0,0,.1); transform: translateY(-2px); }
        .prod-card:active { transform: scale(1.02); }
        .book-btn:hover { filter: brightness(1.08); transform: scale(1.02); }
        .book-btn { transition: all .18s; }
        .tab-pill { transition: all .18s; white-space: nowrap; }
        .gallery-watermark { pointer-events: none; }
        div:hover > .gallery-watermark { opacity: 1 !important; }

        /* service card left color accent strip */
        .svc-card-inner { position:relative; padding-left:14px; }
        .svc-card-inner::before { content:''; position:absolute; left:0; top:4px; bottom:4px; width:3px; border-radius:2px; }

        ::-webkit-scrollbar { width:4px; height:4px; }
        ::-webkit-scrollbar-thumb { background:#D5DEDA; border-radius:4px; }
      `}</style>

      {/* â•â• HERO â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â• */}
      <div ref={heroRef} style={{ position: 'relative' }}>

        {/* Cover photo with full overlay stack */}
        <div style={{
          height: coverUrl ? 260 : 180,
          background: coverUrl
            ? `url(${coverUrl}) center/cover no-repeat`
            : `linear-gradient(135deg, ${brand} 0%, ${brand}cc 100%)`,
          position: 'relative', overflow: 'visible',
        }}>
          {/* Deep gradient from bottom â€” always present so text is readable */}
          {!coverUrl && (<div aria-hidden="true" style={{ position: 'absolute', inset: 0, backgroundImage: heroPat(sectorPreset.key).img, backgroundSize: heroPat(sectorPreset.key).size }} />)}
<div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(to bottom, rgba(0,0,0,.04) 0%, rgba(0,0,0,.18) 40%, rgba(0,0,0,.72) 100%)' }} />

          {/* Share button â€” top right */}
          <button onClick={shareShopLink}
            style={{ position: 'absolute', top: 14, right: 'max(14px, calc(50% - 304px))', zIndex: 4, background: 'rgba(255,255,255,.18)', backdropFilter: 'blur(8px)', WebkitBackdropFilter: 'blur(8px)', border: '1px solid rgba(255,255,255,.32)', borderRadius: 20, padding: '6px 14px', color: '#fff', fontWeight: 700, fontSize: 12, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 5 }}>
            {copied ? 'Copied!' : <><Ico n="share" s={14} c="#fff" /> Share</>}
          </button>

          {/* Open/Closed badge â€” top left on cover */}
          {openStatus && (
            <div style={{ position: 'absolute', top: 14, left: 'max(14px, calc(50% - 304px))', zIndex: 4, display: 'inline-flex', alignItems: 'center', gap: 6, padding: '5px 11px', borderRadius: 20, background: 'rgba(0,0,0,.38)', backdropFilter: 'blur(6px)', WebkitBackdropFilter: 'blur(6px)', border: `1px solid ${openStatus.open ? 'rgba(5,150,105,.5)' : 'rgba(217,119,6,.4)'}` }}>
              <span className={openStatus.open ? 'live-dot' : ''} style={{ width: 7, height: 7, borderRadius: '50%', background: openStatus.open ? '#34d399' : '#fbbf24', display: 'inline-block', flexShrink: 0 }} />
              <span style={{ fontSize: 11, fontWeight: 700, color: '#fff' }}>{openStatus.label}</span>
            </div>
          )}

          {/* Logo overlaid bottom-left of cover */}
          <div style={{ position: 'absolute', bottom: -36, left: 'max(16px, calc(50% - 304px))', zIndex: 5 }}>
            {logoUrl
              ? <img src={logoUrl} alt={shop.name} loading="lazy" style={{ width: 80, height: 80, borderRadius: '50%', objectFit: 'cover', border: '4px solid #fff', display: 'block', boxShadow: '0 4px 20px rgba(0,0,0,.28)' }} />
              : <div style={{ width: 80, height: 80, borderRadius: '50%', background: `linear-gradient(135deg,${brand},${brand}99)`, display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: 'Playfair Display,serif', color: '#fff', fontWeight: 700, fontSize: 30, border: '4px solid #fff', boxShadow: '0 4px 20px rgba(0,0,0,.28)' }}>{(shop.name || '?').replace(/[^A-Za-z0-9 ]/g, '').split(/\s+/).filter(Boolean).map(w => w[0]).join('').slice(0, 2).toUpperCase() || '?'}</div>
            }
          </div>

          {/* Tagline + Est. badge overlaid on photo â€” bottom right */}
          <div style={{ position: 'absolute', bottom: 14, right: 'max(14px, calc(50% - 304px))', zIndex: 4, textAlign: 'right' }}>
            {Number(shop.founded_year) > 0 && (
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: 5, background: 'rgba(0,0,0,.42)', backdropFilter: 'blur(6px)', WebkitBackdropFilter: 'blur(6px)', borderRadius: 12, padding: '3px 10px', border: `1px solid ${brand}66` }}>
                <span style={{ fontSize: 12 }}>ðŸ†</span>
                <span style={{ fontSize: 11, fontWeight: 800, color: '#fff', letterSpacing: '.04em' }}>Est. {shop.founded_year}</span>
              </div>
            )}
          </div>
        </div>

        {/* Name + info card below cover â€” logo offset accounted for */}
        <div style={{ maxWidth: 640, margin: '0 auto', padding: '0 16px' }}>
          {/* Name row: padded left to clear the overlapping logo */}
          <div style={{ paddingLeft: 100, paddingTop: 8, paddingBottom: 4, minHeight: 48 }}>
            <h1 style={{ fontFamily: 'Playfair Display,serif', color: '#1a1a1f', fontSize: 26, fontWeight: 700, margin: 0, lineHeight: 1.2 }}>{shop.name}</h1>
            {shop.business_type && <p style={{ color: '#52635E', fontSize: 13, margin: '2px 0 0' }}>{shop.business_type}</p>}
            {shop.tagline && <p style={{ color: '#10201C', fontSize: 14, margin: '4px 0 0', lineHeight: 1.35 }}>{shop.tagline}</p>}
          </div>

          {/* Info row */}
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 10 }}>
            {shop.address && (
              <a href={`https://maps.google.com/?q=${mapQuery}`} target="_blank" rel="noopener noreferrer"
                style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 12, color: '#52635E', textDecoration: 'none', background: '#fff', border: '1px solid #D5DEDA', borderRadius: 8, padding: '4px 10px' }}>
                <Ico n="pin" s={13} c={brand} /> {shop.address.length > 38 ? shop.address.slice(0, 38) + 'â€¦' : shop.address}
              </a>
            )}
            {shop.instagram && (
              <a href={`https://instagram.com/${shop.instagram.replace('@','')}`} target="_blank" rel="noopener noreferrer"
                style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 12, color: '#52635E', textDecoration: 'none', background: '#fff', border: '1px solid #D5DEDA', borderRadius: 8, padding: '4px 10px' }}>
                <Ico n="insta" s={13} c={brand} /> {shop.instagram}
              </a>
            )}
            {shop.website && (
              <a href={shop.website} target="_blank" rel="noopener noreferrer"
                style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 12, color: brand, textDecoration: 'none', background: '#fff', border: '1px solid #D5DEDA', borderRadius: 8, padding: '4px 10px', fontWeight: 700 }}>
                <Ico n="globe" s={13} c={brand} /> Website
              </a>
            )}
          </div>

          {/* CTA buttons */}
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 14 }}>
            <a href={(services.length > 0 || !hasProducts) ? bookingUrl : '#'} onClick={(services.length > 0 || !hasProducts) ? undefined : (e) => { e.preventDefault(); goTab('products'); setTimeout(() => window.scrollTo({ top: 420, behavior: 'smooth' }), 60) }} className="book-btn"
              style={{ padding: '14px 24px', minHeight: 48, flex: '1 1 160px', justifyContent: 'center', borderRadius: 14, background: `linear-gradient(135deg,${brand},${brand}cc)`, color: '#fff', fontWeight: 800, fontSize: 16, textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: 7, boxShadow: `0 4px 16px ${brand}44` }}>
              {(services.length > 0 || !hasProducts) ? 'Book Appointment' : sectorPreset.shopButton}
            </a>
            {waPhone && (
              <a href={`https://wa.me/${waPhone}?text=${encodeURIComponent(`Hi ${shop.name}! ${sectorPreset.chatLine} ðŸ˜Š`)}`}
                target="_blank" rel="noopener noreferrer"
                style={{ padding: '13px 18px', minHeight: 48, borderRadius: 14, background: '#25D366', color: '#fff', fontWeight: 700, fontSize: 14, textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <Ico n="chat" s={16} c="#fff" /> Chat
              </a>
            )}
            {shop.phone && (
              <a href={`tel:${shop.phone}`}
                style={{ padding: '13px 18px', minHeight: 48, borderRadius: 14, border: '1.5px solid #D5DEDA', background: '#fff', color: '#10201C', fontWeight: 700, fontSize: 14, textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke={brand} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.127.96.361 1.903.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.907.339 1.85.573 2.81.7A2 2 0 0 1 22 16.92z"/></svg>Call
              </a>
            )}
          </div>
        </div>
      </div>

      {/* â•â• SOCIAL PROOF BAR â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â• */}
      <div style={{ maxWidth: 640, margin: '18px auto 0', padding: '0 16px' }}>
        {(services.length > 0 || Number(shop.founded_year) > 0) && (
          <div className="fade-up reveal" style={{ display: 'flex', background: '#fff', borderRadius: 16, border: '1.5px solid #D5DEDA', overflow: 'hidden', boxShadow: '0 2px 12px rgba(16,32,28,.07)' }}>
            {[
              services.length > 0 && { icon: 'ðŸ’…', value: services.length, label: 'Services' },
              shop.founded_year   && { icon: 'ðŸ†', value: `Est. ${shop.founded_year}`, label: 'Founded' },
            ].filter(Boolean).map((s, i, arr) => (
              <div key={i} style={{ flex: 1, textAlign: 'center', padding: '12px 6px', borderRight: i < arr.length - 1 ? '1px solid #D5DEDA' : 'none' }}>
                <div style={{ fontSize: 18 }}>{s.icon}</div>
                <div style={{ fontWeight: 800, fontSize: 15, color: brand, fontFamily: 'Playfair Display,serif', lineHeight: 1.1 }}>{s.value}</div>
                <div style={{ fontSize: 10, color: '#52635E', fontWeight: 600, marginTop: 1 }}>{s.label}</div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* â•â• TABS â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â• */}
      <div style={{ maxWidth: 640, margin: '18px auto 0', padding: '0 16px' }}>
        <div style={{ display: 'flex', gap: 6, overflowX: 'auto', paddingBottom: 2, scrollbarWidth: 'none' }}>
          {tabs.map(t => (
            <button key={t.key} onClick={() => goTab(t.key)} className="tab-pill"
              style={{ padding: '9px 16px', borderRadius: 24, background: tab === t.key ? `linear-gradient(135deg,${brand},${brand}cc)` : '#fff', color: tab === t.key ? '#fff' : '#52635E', fontWeight: 700, fontSize: 13, cursor: 'pointer', fontFamily: 'Nunito,sans-serif', boxShadow: tab === t.key ? `0 3px 12px ${brand}44` : '0 1px 4px rgba(0,0,0,.06)', border: tab !== t.key ? '1.5px solid #D5DEDA' : 'none', flexShrink: 0 }}>
              <Ico n={({ services: 'tag', products: 'bag', gallery: 'image', about: 'info', hours: 'clock' })[t.key]} s={14} c={tab === t.key ? '#fff' : brand} /> {t.label}{t.count !== null ? ` (${t.count})` : ''}
            </button>
          ))}
        </div>
      </div>

      {/* â•â• CONTENT â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â• */}
      <div style={{ maxWidth: 640, margin: '16px auto 0', padding: '0 16px' }}>

        {/* â”€â”€ SERVICES TAB â”€â”€ */}
        {tab === 'services' && (
          <div className="fade-up">
            {services.length === 0 ? (
              <div style={{ textAlign: 'center', padding: '48px 24px', background: '#fff', borderRadius: 16, border: '1.5px solid #D5DEDA' }}>
                <div style={{ fontSize: 48, marginBottom: 12 }}>ðŸ’…</div>
                <p style={{ color: '#52635E', margin: 0 }}>No services listed yet.</p>
                {shop.phone && <a href={`tel:${shop.phone}`} style={{ color: brand, fontWeight: 700 }}>{shop.phone}</a>}
              </div>
            ) : (
              <>
                <div style={{ marginBottom: 18 }}>
                  <div style={{ position: 'relative', marginBottom: serviceCategories.length > 0 ? 10 : 0 }}>
                    <span style={{ position: 'absolute', left: 14, top: '50%', transform: 'translateY(-50%)', fontSize: 15, color: '#52635E' }}><Ico n="search" s={16} c="#52635E" /></span>
                    <input
                      value={serviceSearch}
                      onChange={e => setServiceSearch(e.target.value)}
                      placeholder="Search servicesâ€¦"
                      style={{ width: '100%', padding: '11px 14px 11px 38px', borderRadius: 12, border: '1.5px solid #D5DEDA', fontSize: 14, fontFamily: 'Nunito,sans-serif', boxSizing: 'border-box', outline: 'none', background: '#fff' }}
                    />
                  </div>
                  {serviceCategories.length > 0 && (
                    <div style={{ display: 'flex', gap: 6, overflowX: 'auto', paddingBottom: 2, scrollbarWidth: 'none' }}>
                      <button onClick={() => setServiceCat('')}
                        style={{ padding: '6px 14px', borderRadius: 20, border: serviceCatFilter === '' ? 'none' : '1.5px solid #D5DEDA', background: serviceCatFilter === '' ? brand : '#fff', color: serviceCatFilter === '' ? '#fff' : '#52635E', fontWeight: 700, fontSize: 12, cursor: 'pointer', whiteSpace: 'nowrap', flexShrink: 0, fontFamily: 'Nunito,sans-serif' }}>
                        All
                      </button>
                      {serviceCategories.map(cat => (
                        <button key={cat} onClick={() => setServiceCat(cat)}
                          style={{ padding: '6px 14px', borderRadius: 20, border: serviceCatFilter === cat ? 'none' : '1.5px solid #D5DEDA', background: serviceCatFilter === cat ? brand : '#fff', color: serviceCatFilter === cat ? '#fff' : '#52635E', fontWeight: 700, fontSize: 12, cursor: 'pointer', whiteSpace: 'nowrap', flexShrink: 0, fontFamily: 'Nunito,sans-serif' }}>
                          {getCatEmoji(cat)} {cat}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {filteredServices.length === 0 ? (
                  <div style={{ textAlign: 'center', padding: '40px 20px', background: '#fff', borderRadius: 16, border: '1.5px solid #D5DEDA' }}>
                    <div style={{ fontSize: 40, marginBottom: 10 }}>ðŸ”</div>
                    <p style={{ color: '#52635E', margin: 0 }}>No services match your search.</p>
                  </div>
                ) : (
              Object.entries(groupedServices).map(([cat, svcs]) => (
                <div key={cat} style={{ marginBottom: 28 }}>
                  {/* Category header */}
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12 }}>
                    <div style={{ width: 32, height: 32, borderRadius: 10, background: `linear-gradient(135deg,${brand}22,${brand}44)`, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 16 }}>
                      {getCatEmoji(cat)}
                    </div>
                    <span style={{ fontSize: 13, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '.08em', color: '#52635E' }}>{cat}</span>
                    <div style={{ flex: 1, height: 1, background: '#D5DEDA' }} />
                    <span style={{ fontSize: 11, color: '#52635E' }}>{svcs.length} service{svcs.length !== 1 ? 's' : ''}</span>
                  </div>

                  <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                    {svcs.map(svc => (
                      <div key={svc.id} className="svc-card reveal" onClick={() => openDetail('service', svc)}
                        style={{ background: '#fff', borderRadius: 16, border: '1.5px solid #D5DEDA', display: 'flex', alignItems: 'stretch', gap: 0, cursor: 'pointer', overflow: 'hidden' }}>
                        {/* Left color accent strip */}
                        <div style={{ width: 4, flexShrink: 0, background: `linear-gradient(to bottom, ${brand}, ${brand}66)`, borderRadius: '0 0 0 0' }} />
                        <div style={{ flex: 1, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, padding: '15px 16px' }}>
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <div style={{ fontWeight: 700, fontSize: 14, color: '#1a1a1f', marginBottom: 2 }}>{svc.name}</div>
                            {svc.description && <div style={{ fontSize: 12, color: '#52635E', marginBottom: 5, lineHeight: 1.4 }}>{svc.description}</div>}
                            {/* Duration Â· Price on one line */}
                            <div style={{ fontSize: 12, color: '#52635E', fontWeight: 600 }}>
                              â± {svc.duration_minutes} min
                              <span style={{ margin: '0 6px', opacity: .4 }}>Â·</span>
                              <span style={{ color: brand, fontWeight: 800, fontFamily: 'Playfair Display,serif', fontSize: 13 }}>{fmtPrice(svc.price_kes, shop.currency)}</span>
                            </div>
                          </div>
                          <a href={`${bookingUrl}?service=${encodeURIComponent(svc.name)}`} onClick={e => e.stopPropagation()}
                            style={{ padding: '8px 16px', borderRadius: 10, background: `linear-gradient(135deg,${brand},${brand}cc)`, color: '#fff', fontSize: 12, fontWeight: 700, textDecoration: 'none', whiteSpace: 'nowrap', boxShadow: `0 2px 8px ${brand}33`, flexShrink: 0 }}>
                            Book â†’
                          </a>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ))
            )}
              </>
            )}

            {/* Book all CTA */}
            {services.length > 3 && (
              <div style={{ background: `linear-gradient(135deg,${brand}11,${brand}22)`, border: `1.5px solid ${brand}33`, borderRadius: 16, padding: '20px', textAlign: 'center', marginTop: 8 }}>
                <div style={{ fontFamily: 'Playfair Display,serif', fontSize: 16, color: '#10201C', marginBottom: 6 }}>Ready to book?</div>
                <p style={{ fontSize: 13, color: '#52635E', margin: '0 0 14px' }}>Pick your service, choose your stylist and confirm in under 60 seconds.</p>
                <a href={bookingUrl}
                  style={{ display: 'inline-flex', alignItems: 'center', gap: 7, padding: '12px 28px', borderRadius: 12, background: `linear-gradient(135deg,${brand},${brand}cc)`, color: '#fff', fontWeight: 800, fontSize: 14, textDecoration: 'none', boxShadow: `0 4px 16px ${brand}44` }}>
                  ðŸ“… Book an Appointment
                </a>
              </div>
            )}
          </div>
        )}

        {/* â”€â”€ PRODUCTS / SHOP TAB â”€â”€ */}
        {tab === 'products' && hasProducts && (
          <div className="fade-up">
            {/* Cart summary banner */}
            {cart.length > 0 && (
              <div onClick={() => setCartOpen(true)}
                style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: brand, borderRadius: 14, padding: '13px 18px', marginBottom: 16, cursor: 'pointer', boxShadow: `0 4px 16px ${brand}44` }}>
                <div style={{ color: '#fff', fontWeight: 700, fontSize: 14 }}><Ico n="cart" s={16} c="#fff" /> {cartCount} item{cartCount !== 1 ? 's' : ''} in cart</div>
                <div style={{ color: '#fff', fontWeight: 800, fontSize: 15 }}>{fmtPrice(cartTotal, shop.currency)} â†’</div>
              </div>
            )}

            {/* Search + category filter */}
            <div style={{ marginBottom: 14 }}>
              <div style={{ position: 'relative', marginBottom: productCategories.length > 0 ? 10 : 0 }}>
                <span style={{ position: 'absolute', left: 14, top: '50%', transform: 'translateY(-50%)', fontSize: 15, color: '#52635E' }}><Ico n="search" s={16} c="#52635E" /></span>
                <input
                  value={productSearch}
                  onChange={e => setProductSearch(e.target.value)}
                  placeholder="Search productsâ€¦"
                  style={{ width: '100%', padding: '11px 14px 11px 38px', borderRadius: 12, border: '1.5px solid #D5DEDA', fontSize: 14, fontFamily: 'Nunito,sans-serif', boxSizing: 'border-box', outline: 'none', background: '#fff' }}
                />
              </div>
              {products.length > 1 && (
                <div style={{ display: 'flex', gap: 8, marginBottom: 10 }}>
                  <select value={productSort} onChange={e => setProductSort(e.target.value)} aria-label="Sort products"
                    style={{ flex: 1, minWidth: 0, padding: '9px 12px', borderRadius: 12, border: '1.5px solid #D5DEDA', fontSize: 13, fontFamily: 'Nunito,sans-serif', background: '#fff', color: '#10201C', outline: 'none' }}>
                    <option value="default">Sort: Default</option>
                    <option value="low">Price: Low to high</option>
                    <option value="high">Price: High to low</option>
                    <option value="name">Name: A to Z</option>
                  </select>
                  <input type="number" inputMode="numeric" min="0" value={maxPrice} onChange={e => setMaxPrice(e.target.value)} aria-label="Maximum price" placeholder="Max price"
                    style={{ width: 120, padding: '9px 12px', borderRadius: 12, border: '1.5px solid #D5DEDA', fontSize: 13, fontFamily: 'Nunito,sans-serif', boxSizing: 'border-box', outline: 'none', background: '#fff' }} />
                </div>
              )}
              {productCategories.length > 0 && (
                <div style={{ display: 'flex', gap: 6, overflowX: 'auto', paddingBottom: 2, scrollbarWidth: 'none' }}>
                  <button onClick={() => setProductCat('')}
                    style={{ padding: '6px 14px', borderRadius: 20, border: productCatFilter === '' ? 'none' : '1.5px solid #D5DEDA', background: productCatFilter === '' ? brand : '#fff', color: productCatFilter === '' ? '#fff' : '#52635E', fontWeight: 700, fontSize: 12, cursor: 'pointer', whiteSpace: 'nowrap', flexShrink: 0, fontFamily: 'Nunito,sans-serif' }}>
                    All
                  </button>
                  {productCategories.map(cat => (
                    <button key={cat} onClick={() => setProductCat(cat)}
                      style={{ padding: '6px 14px', borderRadius: 20, border: productCatFilter === cat ? 'none' : '1.5px solid #D5DEDA', background: productCatFilter === cat ? brand : '#fff', color: productCatFilter === cat ? '#fff' : '#52635E', fontWeight: 700, fontSize: 12, cursor: 'pointer', whiteSpace: 'nowrap', flexShrink: 0, fontFamily: 'Nunito,sans-serif' }}>
                      {cat}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {filteredProducts.length === 0 ? (
              <div style={{ textAlign: 'center', padding: '40px 20px', background: '#fff', borderRadius: 16, border: '1.5px solid #D5DEDA' }}>
                <div style={{ marginBottom: 10 }}><Ico n="search" s={34} c="#52635E" /></div>
                <p style={{ color: '#52635E', margin: 0 }}>No products match your filters.</p>
                {(productSearch || productCatFilter || maxPrice) && (<button onClick={() => { setProductSearch(''); setProductCat(''); setMaxPrice(''); setProductSort('default') }} style={{ marginTop: 14, padding: '9px 18px', borderRadius: 10, border: 'none', background: brand, color: '#fff', fontWeight: 700, fontSize: 13, cursor: 'pointer', fontFamily: 'Nunito,sans-serif' }}>Clear filters</button>)}
              </div>
            ) : (
            <div style={{ display: 'grid', gridTemplateColumns: sectorPreset.listRows ? '1fr' : 'repeat(2,1fr)', gap: 12 }}>
              {filteredProducts.map(p => {
                const inCart    = cart.find(i => i.id === p.id)
                const imgUrl    = p.images?.length
                  ? `${PB_URL}/api/files/${p.collectionId}/${p.id}/${p.images[0]}?thumb=400x400`
                  : null
                const outOfStock = p.track_inventory && p.stock_qty === 0

                return (
                  <div key={p.id} className="prod-card" onClick={() => openDetail('product', p)}
                    style={{ background: '#fff', borderRadius: 16, border: `1.5px solid ${inCart ? brand : '#D5DEDA'}`, overflow: 'hidden', opacity: outOfStock ? 0.55 : 1, position: 'relative', ...(sectorPreset.listRows ? { display: 'flex', alignItems: 'stretch' } : {}) }}>

                    {/* Product image */}
                    <div onClick={e => { e.stopPropagation(); imgUrl && setImgModal(imgUrl) }}
                      style={{ ...(sectorPreset.listRows ? { width: 84, minHeight: 84, flexShrink: 0 } : { height: imgUrl ? (sectorPreset.key === 'boutique' ? 210 : 150) : 76 }), position: 'relative', overflow: 'hidden', background: `linear-gradient(135deg,${brand}18,${brand}33)`, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 40, cursor: imgUrl ? 'zoom-in' : 'default' }}>
                      {imgUrl && (<img src={imgUrl} alt={p.name || ''} loading="lazy" decoding="async" width="400" height="400" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />)}
                      {!imgUrl && (<span style={{ fontFamily: 'Playfair Display,serif', fontSize: 28, fontWeight: 700, color: brand, opacity: .8 }}>{(p.name || '?').replace(/[^A-Za-z0-9 ]/g, '').split(/\s+/).filter(Boolean).map(w => w[0]).join('').slice(0, 2).toUpperCase() || '?'}</span>)}
                    </div>

                    {/* Low stock badge */}
                    {sectorPreset.key !== 'restaurant' && p.track_inventory && p.stock_qty !== null && p.stock_qty > 0 && p.stock_qty <= 5 && (
                      <div style={{ position: 'absolute', ...(sectorPreset.listRows ? { bottom: 6, left: 92 } : { top: imgUrl ? (sectorPreset.key === 'boutique' ? 182 : 122) : 48, left: 8 }), background: '#E3B462', color: '#2a1d05', fontSize: 11, fontWeight: 700, padding: '3px 9px 3px 10px', borderRadius: '3px 8px 8px 3px', borderLeft: '4px solid #072A24' }}>
                        Only {r2(p.stock_qty)} left
                      </div>
                    )}
                    {outOfStock && (
                      <div style={{ position: 'absolute', ...(sectorPreset.listRows ? { bottom: 6, left: 92 } : { top: imgUrl ? (sectorPreset.key === 'boutique' ? 182 : 122) : 48, left: 8 }), background: '#9A3B2E', color: '#fff', fontSize: 11, fontWeight: 700, padding: '3px 9px 3px 10px', borderRadius: '3px 8px 8px 3px', borderLeft: '4px solid #4b1912' }}>
                        Out of stock
                      </div>
                    )}
                    {inCart && (
                      <div style={{ position: 'absolute', top: 8, right: 8, background: brand, color: '#fff', fontSize: 9, fontWeight: 800, padding: '2px 7px', borderRadius: 6 }}>
                        In cart
                      </div>
                    )}

                    <div style={{ padding: '10px 12px 12px', ...(sectorPreset.listRows ? { flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', justifyContent: 'center', paddingRight: 104, paddingBottom: (outOfStock || (sectorPreset.key !== 'restaurant' && p.track_inventory && p.stock_qty > 0 && p.stock_qty <= 5)) ? 28 : 12 } : {}) }}>
                      <div style={{ fontWeight: 700, fontSize: 13, color: '#1a1a1f', marginBottom: 2, lineHeight: 1.3 }}>{p.name}</div>
                      {p.brand && <div style={{ fontSize: 11, color: '#52635E', marginBottom: 4 }}>{p.brand}</div>}
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 6, gap: 6 }}>
                        <div>
                          <div style={{ fontWeight: 800, fontSize: 14, color: brand, fontFamily: 'Playfair Display,serif' }}>{fmtPrice(p.price_kes, shop.currency)}</div>
                          {p.compare_price_kes > p.price_kes && (
                            <div style={{ fontSize: 11, color: '#52635E', textDecoration: 'line-through' }}>{fmtPrice(p.compare_price_kes, shop.currency)}</div>
                          )}
                        </div>
                        {!outOfStock && (
                          <button onClick={e => { e.stopPropagation(); addToCart(p) }}
                            style={{ ...(sectorPreset.listRows ? { position: 'absolute', right: 12, top: '50%', transform: 'translateY(-50%)' } : {}), padding: '8px 16px', borderRadius: 10, border: 'none', background: inCart ? '#f0fdf4' : `linear-gradient(135deg,${brand},${brand}cc)`, color: inCart ? '#059669' : '#fff', fontWeight: 700, fontSize: 13, cursor: 'pointer', whiteSpace: 'nowrap', minHeight: 44 }}>
                            {inCart ? 'Added' : '+ Add'}
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                )
              })}
            </div>
            )}

            {/* Order via WhatsApp note */}
            <div style={{ background: '#f0fdf4', border: '1px solid #bbf7d0', borderRadius: 14, padding: '14px 16px', marginTop: 16, display: 'flex', gap: 10, alignItems: 'flex-start' }}>
              <span style={{ flexShrink: 0, marginTop: 1 }}><Ico n="info" s={20} c="#166534" /></span>
              <div style={{ fontSize: 12, color: '#166534', lineHeight: 1.6 }}>
                <strong>How ordering works:</strong> Add items to your cart, then tap "Order via WhatsApp" to send your order directly to {shop.name}. They'll confirm availability and share payment details.
              </div>
            </div>
          </div>
        )}

        {/* â”€â”€ ABOUT TAB â”€â”€ */}
        {tab === 'about' && hasAbout && (
          <div className="fade-up" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>

            {/* Story card */}
            {shop.about_text && (
              <div style={{ background: '#fff', borderRadius: 16, border: '1.5px solid #D5DEDA', padding: '20px 20px' }}>
                <div style={{ fontWeight: 800, fontSize: 12, textTransform: 'uppercase', letterSpacing: '.08em', color: brand, marginBottom: 12 }}>Our Story</div>
                <p style={{ fontSize: 14, color: '#10201C', lineHeight: 1.8, margin: 0 }}>{shop.about_text}</p>
                {Number(shop.founded_year) > 0 && (
                  <div style={{ marginTop: 16, display: 'inline-flex', alignItems: 'center', gap: 8, background: `${brand}11`, padding: '8px 14px', borderRadius: 10 }}>
                    <span style={{ fontSize: 18 }}>ðŸ†</span>
                    <span style={{ fontSize: 13, fontWeight: 700, color: brand }}>Serving customers since {shop.founded_year} Â· {new Date().getFullYear() - shop.founded_year} years of excellence</span>
                  </div>
                )}
              </div>
            )}

            {/* Contact card */}
            <div style={{ background: '#fff', borderRadius: 16, border: '1.5px solid #D5DEDA', padding: '20px' }}>
              <div style={{ fontWeight: 800, fontSize: 12, textTransform: 'uppercase', letterSpacing: '.08em', color: brand, marginBottom: 14 }}>Get in Touch</div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {shop.phone && (
                  <a href={`tel:${shop.phone}`} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 14px', background: '#FAFAF8', borderRadius: 10, textDecoration: 'none', color: '#10201C' }}>
                    <span style={{ fontSize: 20, width: 32, textAlign: 'center' }}>ðŸ“ž</span>
                    <div><div style={{ fontSize: 11, color: '#52635E', fontWeight: 700 }}>PHONE</div><div style={{ fontSize: 14, fontWeight: 600 }}>{shop.phone}</div></div>
                  </a>
                )}
                {waPhone && (
                  <a href={`https://wa.me/${waPhone}`} target="_blank" rel="noopener noreferrer"
                    style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 14px', background: '#f0fdf4', borderRadius: 10, textDecoration: 'none', color: '#166534' }}>
                    <span style={{ fontSize: 20, width: 32, textAlign: 'center' }}>ðŸ’¬</span>
                    <div><div style={{ fontSize: 11, color: '#4ade80', fontWeight: 700 }}>WHATSAPP</div><div style={{ fontSize: 14, fontWeight: 600 }}>Chat with us</div></div>
                  </a>
                )}
                {shop.email && (
                  <a href={`mailto:${shop.email}`} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 14px', background: '#FAFAF8', borderRadius: 10, textDecoration: 'none', color: '#10201C' }}>
                    <span style={{ fontSize: 20, width: 32, textAlign: 'center' }}>âœ‰ï¸</span>
                    <div><div style={{ fontSize: 11, color: '#52635E', fontWeight: 700 }}>EMAIL</div><div style={{ fontSize: 14, fontWeight: 600 }}>{shop.email}</div></div>
                  </a>
                )}
                {shop.address && (
                  <a href={`https://maps.google.com/?q=${mapQuery}`} target="_blank" rel="noopener noreferrer"
                    style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 14px', background: '#FAFAF8', borderRadius: 10, textDecoration: 'none', color: '#10201C' }}>
                    <span style={{ fontSize: 20, width: 32, textAlign: 'center' }}>ðŸ“</span>
                    <div><div style={{ fontSize: 11, color: '#52635E', fontWeight: 700 }}>LOCATION</div><div style={{ fontSize: 14, fontWeight: 600 }}>{shop.address}</div></div>
                  </a>
                )}
                {shop.instagram && (
                  <a href={`https://instagram.com/${shop.instagram.replace('@','')}`} target="_blank" rel="noopener noreferrer"
                    style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 14px', background: '#FAFAF8', borderRadius: 10, textDecoration: 'none', color: '#10201C' }}>
                    <span style={{ fontSize: 20, width: 32, textAlign: 'center' }}>ðŸ“¸</span>
                    <div><div style={{ fontSize: 11, color: '#52635E', fontWeight: 700 }}>INSTAGRAM</div><div style={{ fontSize: 14, fontWeight: 600 }}>{shop.instagram}</div></div>
                  </a>
                )}
              </div>
            </div>

            {/* Meet the Team */}
            {staff.length > 0 && (
              <div style={{ background: '#fff', borderRadius: 16, border: '1.5px solid #D5DEDA', padding: '20px' }}>
                <div style={{ fontWeight: 800, fontSize: 12, textTransform: 'uppercase', letterSpacing: '.08em', color: brand, marginBottom: 14 }}>Meet the Team</div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(84px,1fr))', gap: 14 }}>
                  {staff.map(s => {
                    const staffPhotoUrl = s.photo
                      ? `${PB_URL}/api/files/${s.collectionId}/${s.id}/${s.photo}?thumb=200x200`
                      : null
                    return (
                      <div key={s.id} style={{ textAlign: 'center' }}>
                        {staffPhotoUrl
                          ? <img src={staffPhotoUrl} alt={s.name} loading="lazy" style={{ width: 64, height: 64, borderRadius: '50%', objectFit: 'cover', margin: '0 auto 8px', display: 'block', border: `2px solid ${brand}33` }} />
                          : <div style={{ width: 64, height: 64, borderRadius: '50%', background: getAvatarColor(s.name), color: '#fff', fontWeight: 800, fontSize: 18, display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 8px', textTransform: 'uppercase' }}>{getInitials(s.name)}</div>
                        }
                        <div style={{ fontWeight: 700, fontSize: 12, color: '#1a1a1f', lineHeight: 1.3 }}>{s.name}</div>
                        {s.role && <div style={{ fontSize: 10, color: '#52635E', marginTop: 1 }}>{STAFF_ROLE_LABEL[s.role] || s.role}</div>}
                      </div>
                    )
                  })}
                </div>
              </div>
            )}

           {/* Leave a Review */}
            <div style={{ background: '#fff', borderRadius: 16, border: '1.5px solid #D5DEDA', padding: '20px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
              <div>
                <div style={{ fontWeight: 800, fontSize: 12, textTransform: 'uppercase', letterSpacing: '.08em', color: brand, marginBottom: 4 }}>Share Your Experience</div>
                <div style={{ fontSize: 12, color: '#52635E' }}>Visited {shop.name}? Let others know how it went.</div>
              </div>
              <button onClick={() => setReviewModalOpen(true)}
                style={{ padding: '10px 16px', borderRadius: 10, border: 'none', background: `linear-gradient(135deg,${brand},${brand}cc)`, color: '#fff', fontWeight: 700, fontSize: 13, cursor: 'pointer', whiteSpace: 'nowrap', flexShrink: 0 }}>
                âœï¸ Write a Review
              </button>
            </div>

            {/* Customer Reviews */}
            {reviews.length > 0 && (() => {
              const avgRating = reviews.reduce((s, r) => s + r.rating, 0) / reviews.length
              const dist = [5,4,3,2,1].map(n => ({ star: n, count: reviews.filter(r => r.rating === n).length }))
              return (
              <div style={{ background: '#fff', borderRadius: 16, border: '1.5px solid #D5DEDA', padding: '20px' }}>
                <div style={{ fontWeight: 800, fontSize: 12, textTransform: 'uppercase', letterSpacing: '.08em', color: brand, marginBottom: 14 }}>Customer Reviews</div>

                {/* â”€â”€ Rating summary header â”€â”€ */}
                <div style={{ display: 'flex', gap: 18, alignItems: 'center', background: '#FAFAF8', borderRadius: 14, padding: '16px', marginBottom: 18 }}>
                  {/* Big average */}
                  <div style={{ textAlign: 'center', flexShrink: 0 }}>
                    <div style={{ fontFamily: 'Playfair Display,serif', fontSize: 40, fontWeight: 800, color: brand, lineHeight: 1 }}>{avgRating.toFixed(1)}</div>
                    <div style={{ fontSize: 16, color: '#d97706', letterSpacing: 1, marginTop: 3 }}>
                      {'â˜…'.repeat(Math.round(avgRating))}{'â˜†'.repeat(5 - Math.round(avgRating))}
                    </div>
                    <div style={{ fontSize: 11, color: '#52635E', fontWeight: 600, marginTop: 4 }}>{reviews.length} review{reviews.length !== 1 ? 's' : ''}</div>
                  </div>
                  {/* Distribution bars */}
                  <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 5 }}>
                    {dist.map(({ star, count }) => {
                      const pct = reviews.length > 0 ? (count / reviews.length) * 100 : 0
                      return (
                        <div key={star} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                          <span style={{ fontSize: 10, fontWeight: 700, color: '#52635E', minWidth: 8, textAlign: 'right' }}>{star}</span>
                          <span style={{ fontSize: 10, color: '#d97706' }}>â˜…</span>
                          <div style={{ flex: 1, height: 6, borderRadius: 4, background: '#D5DEDA', overflow: 'hidden' }}>
                            <div style={{ width: `${pct}%`, height: '100%', background: pct > 0 ? `linear-gradient(90deg,${brand},${brand}cc)` : 'transparent', borderRadius: 4, transition: 'width .4s ease' }} />
                          </div>
                          <span style={{ fontSize: 10, color: '#52635E', minWidth: 14, textAlign: 'right' }}>{count}</span>
                        </div>
                      )
                    })}
                  </div>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                  {reviews.map(r => (
                    <div key={r.id} style={{ background: '#FAFAF8', borderRadius: 12, padding: '14px 16px' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                        <span style={{ fontWeight: 700, fontSize: 13, color: '#1a1a1f' }}>{r.customer_name}</span>
                        <span style={{ fontSize: 13, color: '#d97706' }}>{'â˜…'.repeat(r.rating)}{'â˜†'.repeat(5 - r.rating)}</span>
                      </div>
                      <p style={{ fontSize: 13, color: '#10201C', lineHeight: 1.6, margin: 0 }}>{r.review_text}</p>
                      {r.owner_reply && (
                        <div style={{ marginTop: 10, background: '#fff', borderRadius: 8, padding: '8px 12px', borderLeft: `3px solid ${brand}` }}>
                          <div style={{ fontSize: 11, fontWeight: 700, color: brand, marginBottom: 3 }}>ðŸ’¬ {shop.name} responded</div>
                          <div style={{ fontSize: 12, color: '#10201C', lineHeight: 1.5 }}>{r.owner_reply}</div>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
              )
            })()}

            {/* Map embed */}
            {shop.address && (
              <div style={{ borderRadius: 16, overflow: 'hidden', border: '1.5px solid #D5DEDA' }}>
                <iframe
                  title="map"
                  width="100%" height="200"
                  style={{ border: 0, display: 'block' }}
                  loading="lazy"
                  src={`https://maps.google.com/maps?q=${mapQuery}&output=embed&z=15`}
                />
                <div style={{ background: '#fff', padding: '10px 16px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ fontSize: 13, color: '#10201C', fontWeight: 600 }}>ðŸ“ {shop.address}</span>
                  <a href={`https://maps.google.com/?q=${mapQuery}`} target="_blank" rel="noopener noreferrer"
                    style={{ fontSize: 12, color: brand, fontWeight: 700, textDecoration: 'none' }}>
                    Directions â†’
                  </a>
                </div>
              </div>
            )}
          </div>
        )}

        {/* â”€â”€ GALLERY TAB â”€â”€ */}
        {tab === 'gallery' && hasGallery && (() => {
          // Before/after drag handler
          const handleBADrag = (imgId, e) => {
            const rect = e.currentTarget.getBoundingClientRect()
            const clientX = e.touches ? e.touches[0].clientX : e.clientX
            const pct = Math.min(100, Math.max(0, ((clientX - rect.left) / rect.width) * 100))
            setBeforeAfterPos(prev => ({ ...prev, [imgId]: pct }))
          }

          const toggleHeart = (imgId) => {
            setGalleryHearts(prev => ({ ...prev, [imgId]: !prev[imgId] }))
          }

          const featuredImg = filteredGallery.find(g => g.isFeatured) || filteredGallery[0]
          const gridImages  = filteredGallery.filter(g => g !== featuredImg)

          return (
            <div className="fade-up">

              {/* â”€â”€ Category filter pills â”€â”€ */}
              {galleryCategories.length > 0 && (
                <div style={{ display: 'flex', gap: 6, overflowX: 'auto', paddingBottom: 10, scrollbarWidth: 'none', marginBottom: 8 }}>
                  {['All', ...galleryCategories].map(cat => (
                    <button key={cat}
                      onClick={() => setGalleryCatFilter(cat === 'All' ? '' : cat)}
                      style={{
                        padding: '6px 16px', borderRadius: 20,
                        background: (cat === 'All' ? galleryCatFilter === '' : galleryCatFilter === cat)
                          ? brand : '#fff',
                        color: (cat === 'All' ? galleryCatFilter === '' : galleryCatFilter === cat)
                          ? '#fff' : '#52635E',
                        fontWeight: 700, fontSize: 12, cursor: 'pointer',
                        whiteSpace: 'nowrap', flexShrink: 0,
                        fontFamily: 'Nunito,sans-serif',
                        border: (cat === 'All' ? galleryCatFilter === '' : galleryCatFilter === cat)
                          ? 'none' : '1.5px solid #D5DEDA',
                        boxShadow: (cat === 'All' ? galleryCatFilter === '' : galleryCatFilter === cat)
                          ? `0 2px 8px ${brand}44` : 'none',
                      }}>
                      {cat}
                    </button>
                  ))}
                </div>
              )}

              {/* â”€â”€ HERO / FEATURED photo â€” full width â”€â”€ */}
              {featuredImg && (
                <div className="reveal" style={{ marginBottom: 12, borderRadius: 18, overflow: 'hidden', position: 'relative', border: '2px solid #D5DEDA', boxShadow: `0 8px 32px ${brand}22` }}>

                  {featuredImg.isFeatured && (
                    <div style={{ position: 'absolute', top: 12, left: 12, zIndex: 10, background: `linear-gradient(135deg,${brand},${brand}cc)`, color: '#fff', fontSize: 11, fontWeight: 800, padding: '4px 10px', borderRadius: 20, letterSpacing: '.04em' }}>
                      â­ Featured Work
                    </div>
                  )}

                  {/* Before/After slider if before_image exists */}
                  {featuredImg.beforeUrl ? (
                    <div
                      style={{ position: 'relative', height: 280, userSelect: 'none', cursor: 'ew-resize', touchAction: 'none' }}
                      onMouseMove={e => handleBADrag(featuredImg.id, e)}
                      onTouchMove={e => handleBADrag(featuredImg.id, e)}
                    >
                      {/* AFTER image â€” full width behind */}
                      <img src={featuredImg.url} alt="After" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />
                      {/* BEFORE image â€” clipped by slider position */}
                      <div style={{ position: 'absolute', inset: 0, width: `${beforeAfterPos[featuredImg.id] ?? 50}%`, overflow: 'hidden' }}>
                        <img src={featuredImg.beforeUrl} alt="Before" style={{ position: 'absolute', inset: 0, width: `${10000 / (beforeAfterPos[featuredImg.id] ?? 50)}%`, height: '100%', objectFit: 'cover', display: 'block' }} />
                      </div>
                      {/* Divider line */}
                      <div style={{ position: 'absolute', top: 0, bottom: 0, left: `${beforeAfterPos[featuredImg.id] ?? 50}%`, width: 3, background: '#fff', boxShadow: '0 0 8px rgba(0,0,0,.5)', transform: 'translateX(-50%)', zIndex: 5 }}>
                        <div style={{ position: 'absolute', top: '50%', left: '50%', transform: 'translate(-50%,-50%)', width: 36, height: 36, borderRadius: '50%', background: '#fff', boxShadow: '0 2px 12px rgba(0,0,0,.35)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 14, fontWeight: 800, color: brand, userSelect: 'none' }}>âŸº</div>
                      </div>
                      {/* Before / After labels */}
                      <div style={{ position: 'absolute', bottom: 12, left: 12, background: 'rgba(0,0,0,.5)', color: '#fff', fontSize: 10, fontWeight: 800, padding: '3px 8px', borderRadius: 6, letterSpacing: '.06em' }}>BEFORE</div>
                      <div style={{ position: 'absolute', bottom: 12, right: 12, background: `${brand}cc`, color: '#fff', fontSize: 10, fontWeight: 800, padding: '3px 8px', borderRadius: 6, letterSpacing: '.06em' }}>AFTER</div>
                    </div>
                  ) : (
                    <div onClick={() => setGalleryModal(featuredImg)} style={{ cursor: 'zoom-in' }}>
                      <img src={featuredImg.url} alt={featuredImg.caption || 'Gallery'} style={{ width: '100%', height: 280, objectFit: 'cover', display: 'block' }} />
                    </div>
                  )}

                  {/* Caption + actions bar */}
                  <div style={{ background: '#fff', padding: '12px 16px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      {featuredImg.caption && <div style={{ fontWeight: 700, fontSize: 14, color: '#1a1a1f', marginBottom: 2 }}>{featuredImg.caption}</div>}
                      {featuredImg.serviceName && (
                        <div style={{ fontSize: 12, color: brand, fontWeight: 700 }}>
                          ðŸ’… {featuredImg.serviceName}
                        </div>
                      )}
                    </div>
                    <div style={{ display: 'flex', gap: 8, flexShrink: 0, alignItems: 'center' }}>
                      <button onClick={() => toggleHeart(featuredImg.id)}
                        style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: 22, lineHeight: 1, padding: 4, transition: 'transform .15s', transform: galleryHearts[featuredImg.id] ? 'scale(1.25)' : 'scale(1)' }}>
                        {galleryHearts[featuredImg.id] ? 'â¤ï¸' : 'ðŸ¤'}
                      </button>
                      {featuredImg.serviceName && waPhone && (
                        <a href={`https://wa.me/${waPhone}?text=${encodeURIComponent(`Hi ${shop.name}! I saw this look on your gallery and I'd love to get it done ðŸ˜\n\nService: ${featuredImg.serviceName}${featuredImg.caption ? `\nLook: ${featuredImg.caption}` : ''}\n\nIs this available to book?`)}`}
                          target="_blank" rel="noopener noreferrer"
                          style={{ padding: '7px 14px', borderRadius: 10, background: '#25D366', color: '#fff', fontWeight: 700, fontSize: 12, textDecoration: 'none', whiteSpace: 'nowrap' }}>
                          Request This Look
                        </a>
                      )}
                      {!featuredImg.serviceName && canBook && (
                        <a href={bookingUrl}
                          style={{ padding: '7px 14px', borderRadius: 10, background: `linear-gradient(135deg,${brand},${brand}cc)`, color: '#fff', fontWeight: 700, fontSize: 12, textDecoration: 'none', whiteSpace: 'nowrap' }}>
                          Book Now â†’
                        </a>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {/* â”€â”€ Masonry 2-column grid for remaining photos â”€â”€ */}
              {gridImages.length > 0 && (
                <div style={{ columns: 2, columnGap: 10 }}>
                  {gridImages.map((img) => (
                    <div key={img.id} className="reveal"
                      style={{ breakInside: 'avoid', marginBottom: 10, borderRadius: 14, overflow: 'hidden', border: '1.5px solid #D5DEDA', background: `${brand}10`, position: 'relative', display: 'block' }}>

                      {/* Before/after on grid item */}
                      {img.beforeUrl ? (
                        <div
                          style={{ position: 'relative', height: 160, userSelect: 'none', cursor: 'ew-resize', touchAction: 'none' }}
                          onMouseMove={e => handleBADrag(img.id, e)}
                          onTouchMove={e => handleBADrag(img.id, e)}
                        >
                          <img src={img.url} alt="After" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }} />
                          <div style={{ position: 'absolute', inset: 0, width: `${beforeAfterPos[img.id] ?? 50}%`, overflow: 'hidden' }}>
                            <img src={img.beforeUrl} alt="Before" style={{ position: 'absolute', inset: 0, width: `${10000 / (beforeAfterPos[img.id] ?? 50)}%`, height: '100%', objectFit: 'cover' }} />
                          </div>
                          <div style={{ position: 'absolute', top: 0, bottom: 0, left: `${beforeAfterPos[img.id] ?? 50}%`, width: 2, background: '#fff', transform: 'translateX(-50%)', zIndex: 5 }}>
                            <div style={{ position: 'absolute', top: '50%', left: '50%', transform: 'translate(-50%,-50%)', width: 26, height: 26, borderRadius: '50%', background: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 10, fontWeight: 800, color: brand, boxShadow: '0 1px 6px rgba(0,0,0,.3)' }}>âŸº</div>
                          </div>
                          <div style={{ position: 'absolute', bottom: 6, left: 6, background: 'rgba(0,0,0,.5)', color: '#fff', fontSize: 9, fontWeight: 800, padding: '2px 6px', borderRadius: 4 }}>B</div>
                          <div style={{ position: 'absolute', bottom: 6, right: 6, background: `${brand}cc`, color: '#fff', fontSize: 9, fontWeight: 800, padding: '2px 6px', borderRadius: 4 }}>A</div>
                        </div>
                      ) : (
                        <div onClick={() => setGalleryModal(img)} style={{ cursor: 'zoom-in', position: 'relative' }}>
                          <img
                            src={img.thumbUrl}
                            alt={img.caption || 'Gallery'}
                            loading="lazy"
                            style={{ width: '100%', display: 'block' }}
                          />
                          {/* Hover watermark overlay */}
                          <div className="gallery-watermark" style={{ position: 'absolute', inset: 0, background: 'rgba(0,0,0,0)', display: 'flex', alignItems: 'flex-end', justifyContent: 'flex-end', padding: 6, opacity: 0, transition: 'opacity .2s' }}>
                            <span style={{ fontSize: 9, color: 'rgba(255,255,255,.7)', fontWeight: 700, background: 'rgba(0,0,0,.4)', padding: '2px 6px', borderRadius: 4 }}>{shop.name}</span>
                          </div>
                        </div>
                      )}

                      {/* Caption overlay on non-BA photos */}
                      {!img.beforeUrl && img.caption && (
                        <div style={{ position: 'absolute', bottom: 0, left: 0, right: 0, background: 'linear-gradient(to top,rgba(0,0,0,.65) 0%,transparent 100%)', padding: '20px 8px 6px', pointerEvents: 'none' }}>
                          <div style={{ fontSize: 10, color: '#fff', fontWeight: 600, lineHeight: 1.3 }}>{img.caption}</div>
                        </div>
                      )}

                      {/* Bottom action bar */}
                      <div style={{ background: '#fff', padding: '6px 10px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                        <div style={{ minWidth: 0, flex: 1 }}>
                          {img.serviceName && (
                            <div style={{ fontSize: 10, color: brand, fontWeight: 700, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>ðŸ’… {img.serviceName}</div>
                          )}
                        </div>
                        <div style={{ display: 'flex', gap: 4, alignItems: 'center', flexShrink: 0 }}>
                          <button onClick={() => toggleHeart(img.id)}
                            style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: 16, lineHeight: 1, padding: 2, transition: 'transform .15s', transform: galleryHearts[img.id] ? 'scale(1.2)' : 'scale(1)' }}>
                            {galleryHearts[img.id] ? 'â¤ï¸' : 'ðŸ¤'}
                          </button>
                          {img.serviceName && waPhone ? (
                            <a href={`https://wa.me/${waPhone}?text=${encodeURIComponent(`Hi ${shop.name}! I love this look from your gallery ðŸ˜\n\nService: ${img.serviceName}${img.caption ? `\nLook: ${img.caption}` : ''}\n\nCan I book this?`)}`}
                              target="_blank" rel="noopener noreferrer"
                              style={{ fontSize: 10, padding: '4px 8px', borderRadius: 8, background: '#25D366', color: '#fff', fontWeight: 700, textDecoration: 'none', whiteSpace: 'nowrap' }}>
                              Request
                            </a>
                          ) : (
                            <a href={bookingUrl}
                              style={{ fontSize: 10, padding: '4px 8px', borderRadius: 8, background: `${brand}18`, color: brand, fontWeight: 700, textDecoration: 'none', whiteSpace: 'nowrap' }}>
                              Book
                            </a>
                          )}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {filteredGallery.length === 0 && (
                <div style={{ textAlign: 'center', padding: '48px 20px', background: '#fff', borderRadius: 16, border: '1.5px solid #D5DEDA' }}>
                  <div style={{ fontSize: 40, marginBottom: 10 }}>ðŸ–¼ï¸</div>
                  <p style={{ color: '#52635E', margin: 0 }}>No photos in this category yet.</p>
                </div>
              )}

              {/* â”€â”€ Book CTA at the bottom â”€â”€ */}
              <div style={{ background: `linear-gradient(135deg,${brand}11,${brand}22)`, border: `1px solid ${brand}33`, borderRadius: 16, padding: '18px', display: 'flex', gap: 14, alignItems: 'center', marginTop: 10 }}>
                <span style={{ fontSize: 32, flexShrink: 0 }}>ðŸ“…</span>
                <div style={{ flex: 1 }}>
                  <div style={{ fontSize: 15, fontWeight: 800, color: '#10201C', marginBottom: 3, fontFamily: 'Playfair Display,serif' }}>Like what you see?</div>
                  <div style={{ fontSize: 12, color: '#52635E' }}>Book your appointment with {shop.name} today â€” takes under 60 seconds.</div>
                </div>
                <a href={bookingUrl}
                  style={{ padding: '10px 18px', borderRadius: 12, background: `linear-gradient(135deg,${brand},${brand}cc)`, color: '#fff', fontWeight: 800, fontSize: 13, textDecoration: 'none', whiteSpace: 'nowrap', boxShadow: `0 3px 12px ${brand}44`, flexShrink: 0 }}>
                  Book â†’
                </a>
              </div>
            </div>
          )
        })()}

        {/* â”€â”€ HOURS TAB â”€â”€ */}
        {tab === 'hours' && hasHours && (
          <div className="fade-up">
            <div style={{ background: '#fff', borderRadius: 16, border: '1.5px solid #D5DEDA', padding: '20px', marginBottom: 16 }}>
              <div style={{ fontWeight: 800, fontSize: 12, textTransform: 'uppercase', letterSpacing: '.08em', color: brand, marginBottom: 14 }}>Opening Hours</div>

              {openStatus && (
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '10px 14px', borderRadius: 10, background: openStatus.open ? '#f0fdf4' : '#fef3c7', marginBottom: 16 }}>
                  <span className={openStatus.open ? 'live-dot' : ''} style={{ width: 9, height: 9, borderRadius: '50%', background: openStatus.open ? '#059669' : '#d97706', display: 'inline-block', flexShrink: 0 }} />
                  <span style={{ fontSize: 14, fontWeight: 700, color: openStatus.open ? '#059669' : '#92400e' }}>{openStatus.label}</span>
                </div>
              )}

              <div style={{ display: 'flex', flexDirection: 'column', gap: 0 }}>
                {DAYS.map((day, idx) => {
                  const hrs     = shop.business_hours?.[day]
                  if (!hrs) return null
                  const dowJS   = new Date().getDay()
                  const todayKey = DAYS[dowJS === 0 ? 6 : dowJS - 1]
                  const isToday  = todayKey === day
                  return (
                    <div key={day} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: idx < DAYS.length - 1 ? '1px solid #FAFAF8' : 'none', background: isToday ? `${brand}08` : 'transparent', margin: isToday ? '0 -4px' : 0, padding: isToday ? '11px 4px' : '11px 0', borderRadius: isToday ? 8 : 0 }}>
                      <span style={{ fontSize: 14, fontWeight: isToday ? 800 : 500, color: isToday ? brand : '#10201C' }}>
                        {day}{isToday ? ' Â· Today' : ''}
                      </span>
                      <span style={{ fontSize: 14, fontWeight: 600, color: hrs.closed ? '#52635E' : isToday ? brand : '#10201C' }}>
                        {hrs.closed ? 'ðŸ”´ Closed' : `${hrs.open} â€“ ${hrs.close}`}
                      </span>
                    </div>
                  )
                })}
              </div>
            </div>

            {/* Book reminder */}
            <div style={{ background: `linear-gradient(135deg,${brand}11,${brand}22)`, border: `1px solid ${brand}33`, borderRadius: 14, padding: '16px 18px', display: 'flex', gap: 12, alignItems: 'center' }}>
              <span style={{ fontSize: 28, flexShrink: 0 }}>ðŸ“…</span>
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: 14, fontWeight: 700, color: '#10201C', marginBottom: 4 }}>Book your appointment online</div>
                <div style={{ fontSize: 12, color: '#52635E' }}>Skip the call â€” pick your time and confirm in under 60 seconds.</div>
              </div>
              <a href={bookingUrl}
                style={{ padding: '9px 16px', borderRadius: 10, background: `linear-gradient(135deg,${brand},${brand}cc)`, color: '#fff', fontWeight: 700, fontSize: 13, textDecoration: 'none', whiteSpace: 'nowrap', boxShadow: `0 2px 8px ${brand}33`, flexShrink: 0 }}>
                Book â†’
              </a>
            </div>
          </div>
        )}

      </div>

      {/* â•â• FOOTER â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â• */}
      <div style={{ maxWidth: 640, margin: '32px auto 0', padding: '0 16px' }}>
        <div style={{ background: '#fff', borderRadius: 16, border: '1.5px solid #D5DEDA', padding: '20px', display: 'flex', flexDirection: 'column', gap: 12, alignItems: 'center', textAlign: 'center' }}>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', justifyContent: 'center' }}>
            {canBook && (<a href={bookingUrl}
              style={{ padding: '9px 18px', borderRadius: 10, background: `linear-gradient(135deg,${brand},${brand}cc)`, color: '#fff', fontWeight: 700, fontSize: 13, textDecoration: 'none' }}>
              <Ico n="clock" s={14} c="#fff" /> Book Now
            </a>)}
            {waPhone && (
              <a href={`https://wa.me/${waPhone}`} target="_blank" rel="noopener noreferrer"
                style={{ padding: '9px 18px', borderRadius: 10, background: '#25D366', color: '#fff', fontWeight: 700, fontSize: 13, textDecoration: 'none' }}>
                <Ico n="chat" s={14} c="#fff" /> WhatsApp
              </a>
            )}
            <button onClick={shareShopLink}
              style={{ padding: '9px 18px', borderRadius: 10, border: '1.5px solid #D5DEDA', background: '#fff', color: '#10201C', fontWeight: 700, fontSize: 13, cursor: 'pointer', fontFamily: 'Nunito,sans-serif' }}>
              {copied ? 'Copied!' : <><Ico n="link" s={15} c={brand} /> Share link</>}
            </button>
            <button onClick={shareStoryCard} disabled={sharing}
              style={{ padding: '9px 18px', borderRadius: 10, border: '1.5px solid #D5DEDA', background: sharing ? '#E4EEEA' : '#fff', color: '#10201C', fontWeight: 700, fontSize: 13, cursor: sharing ? 'wait' : 'pointer', fontFamily: 'Nunito,sans-serif', opacity: sharing ? .7 : 1 }}>
              {sharing ? 'â³ Generatingâ€¦' : <><Ico n="share" s={15} c={brand} /> Share as Story</>}
            </button>
            {services.length > 0 && (
              <button onClick={downloadPriceList} disabled={downloadingPriceList}
                style={{ padding: '9px 18px', borderRadius: 10, border: '1.5px solid #D5DEDA', background: downloadingPriceList ? '#E4EEEA' : '#fff', color: '#10201C', fontWeight: 700, fontSize: 13, cursor: downloadingPriceList ? 'wait' : 'pointer', fontFamily: 'Nunito,sans-serif', opacity: downloadingPriceList ? .7 : 1 }}>
                {downloadingPriceList ? 'â³ Generatingâ€¦' : <><Ico n="tag" s={15} c={brand} /> Price List</>}
              </button>
            )}
          </div>
          <p style={{ fontSize: 11, color: '#D5DEDA', margin: 0 }}>
            Powered by <strong style={{ color: brand }}>SalesTrack</strong> Â· Run your business from your phone
          </p>
        </div>
      </div>

      {/* â”€â”€ Off-screen story card (1080Ã—1920 ratio, rendered by html2canvas) â”€â”€ */}
      <div ref={storyCardRef} style={{
        display: 'none', position: 'fixed', left: -9999, top: 0, zIndex: -1,
        width: 360, height: 640, flexDirection: 'column', overflow: 'hidden',
        fontFamily: 'Nunito,sans-serif', background: '#FAFAF8',
      }}>
        {/* Cover */}
        <div style={{ flex: '0 0 220px', position: 'relative', background: coverUrl ? `url(${coverUrl}) center/cover no-repeat` : `linear-gradient(135deg,${brand},${brand}66)` }}>
          <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(to bottom,rgba(0,0,0,.04),rgba(0,0,0,.7))' }} />
          {/* Logo */}
          {logoUrl && <img src={logoUrl} crossOrigin="anonymous" alt="" style={{ position: 'absolute', bottom: -28, left: 20, width: 60, height: 60, borderRadius: '50%', border: '3px solid #fff', objectFit: 'cover' }} />}
          {/* Tagline */}
          <div style={{ position: 'absolute', bottom: 14, right: 14, textAlign: 'right' }}>
            {shop.tagline && <div style={{ fontSize: 11, fontStyle: 'italic', color: 'rgba(255,255,255,.9)', fontFamily: 'Playfair Display,serif', textShadow: '0 1px 4px rgba(0,0,0,.6)', maxWidth: 160 }}>"{shop.tagline}"</div>}
            {Number(shop.founded_year) > 0 && <div style={{ fontSize: 10, fontWeight: 800, color: '#fff', marginTop: 3 }}>ðŸ† Est. {shop.founded_year}</div>}
          </div>
        </div>
        {/* Body */}
        <div style={{ flex: 1, padding: '36px 20px 20px', display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ fontFamily: 'Playfair Display,serif', fontSize: 22, fontWeight: 700, color: '#1a1a1f', lineHeight: 1.2 }}>{shop.name}</div>
          {shop.address && <div style={{ fontSize: 11, color: '#52635E' }}>ðŸ“ {shop.address}</div>}
          {/* Stats row */}
          <div style={{ display: 'flex', gap: 8, marginTop: 4 }}>
            {services.length > 0 && <div style={{ background: `${brand}18`, borderRadius: 8, padding: '6px 10px', fontSize: 11, fontWeight: 700, color: brand }}>ðŸ’… {services.length} Services</div>}
            {openStatus && <div style={{ background: openStatus.open ? '#f0fdf4' : '#fef3c7', borderRadius: 8, padding: '6px 10px', fontSize: 11, fontWeight: 700, color: openStatus.open ? '#059669' : '#92400e' }}>{openStatus.open ? 'ðŸŸ¢ Open now' : 'ðŸ”´ Closed'}</div>}
          </div>
          {/* Top services */}
          {services.slice(0, 3).map(svc => (
            <div key={svc.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: '#fff', borderRadius: 10, padding: '8px 12px', border: '1px solid #D5DEDA' }}>
              <span style={{ fontSize: 12, fontWeight: 700, color: '#1a1a1f' }}>{svc.name}</span>
              <span style={{ fontSize: 12, fontWeight: 800, color: brand, fontFamily: 'Playfair Display,serif' }}>{fmtPrice(svc.price_kes, shop.currency)}</span>
            </div>
          ))}
          {/* QR-style CTA */}
          <div style={{ marginTop: 'auto', background: `linear-gradient(135deg,${brand},${brand}cc)`, borderRadius: 12, padding: '12px 16px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div>
              <div style={{ fontSize: 11, color: 'rgba(255,255,255,.8)' }}>Book online</div>
              <div style={{ fontSize: 10, color: 'rgba(255,255,255,.65)', marginTop: 1 }}>{bookingUrl.replace('https://', '')}</div>
            </div>
            <div style={{ fontSize: 22 }}>ðŸ“…</div>
          </div>
          <div style={{ textAlign: 'center', fontSize: 9, color: '#D5DEDA', marginTop: 2 }}>Powered by SalesTrack</div>
        </div>
      </div>

      {/* â”€â”€ Off-screen price list (auto-height, rendered by html2canvas) â”€â”€ */}
      <div ref={priceListRef} style={{
        display: 'none', position: 'fixed', left: -9999, top: 0, zIndex: -1,
        width: 400, flexDirection: 'column',
        fontFamily: 'Nunito,sans-serif', background: '#fff', padding: '32px 28px',
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 14, marginBottom: 20, paddingBottom: 20, borderBottom: `3px solid ${brand}` }}>
          {logoUrl
            ? <img src={logoUrl} crossOrigin="anonymous" alt="" style={{ width: 56, height: 56, borderRadius: '50%', objectFit: 'cover', border: `2px solid ${brand}` }} />
            : <div style={{ width: 56, height: 56, borderRadius: '50%', background: brand, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 26, color: '#fff' }}>ðŸª</div>
          }
          <div>
            <div style={{ fontFamily: 'Playfair Display,serif', fontSize: 22, fontWeight: 700, color: '#1a1a1f' }}>{shop.name}</div>
            <div style={{ fontSize: 12, color: brand, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '.06em', marginTop: 2 }}>Price List</div>
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          {services.map(svc => (
            <div key={svc.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 0', borderBottom: '1px solid #D5DEDA' }}>
              <div>
                <div style={{ fontWeight: 700, fontSize: 14, color: '#1a1a1f' }}>{svc.name}</div>
                <div style={{ fontSize: 11, color: '#52635E', marginTop: 2 }}>â± {svc.duration_minutes} min</div>
              </div>
              <div style={{ fontWeight: 800, fontSize: 15, color: brand, fontFamily: 'Playfair Display,serif', whiteSpace: 'nowrap' }}>{fmtPrice(svc.price_kes, shop.currency)}</div>
            </div>
          ))}
        </div>

        <div style={{ marginTop: 24, background: `linear-gradient(135deg,${brand},${brand}cc)`, borderRadius: 12, padding: '14px 18px', textAlign: 'center' }}>
          <div style={{ fontSize: 12, color: 'rgba(255,255,255,.85)', marginBottom: 3 }}>Book online anytime</div>
          <div style={{ fontSize: 13, color: '#fff', fontWeight: 700 }}>{bookingUrl.replace('https://', '')}</div>
        </div>
        <div style={{ textAlign: 'center', fontSize: 10, color: '#D5DEDA', marginTop: 14 }}>Powered by SalesTrack</div>
      </div>

      {/* â•â• STICKY BOTTOM BAR (mobile) â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â• */}
      <div style={{ position: 'fixed', bottom: 0, left: 0, right: 0, display: (canBook || cart.length > 0) ? 'block' : 'none', background: '#fff', borderTop: '1px solid #D5DEDA', padding: '10px 16px', zIndex: 200, paddingBottom: 'calc(10px + env(safe-area-inset-bottom,0px))' }}>
        <div style={{ maxWidth: 640, margin: '0 auto', display: 'flex', gap: 8 }}>
          {cart.length > 0 ? (
            <button onClick={() => setCartOpen(true)}
              style={{ flex: 1, padding: '13px', borderRadius: 14, border: 'none', background: `linear-gradient(135deg,${brand},${brand}cc)`, color: '#fff', fontWeight: 800, fontSize: 15, cursor: 'pointer', fontFamily: 'Nunito,sans-serif', display: 'flex', justifyContent: 'space-between', alignItems: 'center', boxShadow: `0 4px 16px ${brand}44` }}>
              <span><Ico n="cart" s={16} c="#fff" /> {cartCount} item{cartCount !== 1 ? 's' : ''}</span>
              <span>{fmtPrice(cartTotal, shop.currency)} Â· View cart â†’</span>
            </button>
          ) : (
            <a href={bookingUrl}
              style={{ flex: 1, padding: '13px', borderRadius: 14, background: `linear-gradient(135deg,${brand},${brand}cc)`, color: '#fff', fontWeight: 800, fontSize: 15, textDecoration: 'none', textAlign: 'center', boxShadow: `0 4px 16px ${brand}44` }}>
              ðŸ“… Book an Appointment
            </a>
          )}
        </div>
      </div>

      {/* â•â• ITEM DETAIL VIEW â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â• */}
      {(detailService || detailProduct) && (
        <div onClick={e => e.target === e.currentTarget && closeDetail()}
          style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.48)', zIndex: 500, display: 'flex', alignItems: 'flex-end', justifyContent: 'center' }}>
          <div className="slide-up" style={{ background: '#fff', borderRadius: '20px 20px 0 0', width: '100%', maxWidth: 640, maxHeight: '90vh', overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>

            {/* Drawer header + breadcrumb */}
            <div style={{ padding: '14px 20px', borderBottom: '1px solid #D5DEDA', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexShrink: 0 }}>
              <div style={{ fontSize: 12, color: '#52635E' }}>
                <span style={{ cursor: 'pointer' }} onClick={closeDetail}>{shop.name}</span>
                {' / '}
                <span style={{ cursor: 'pointer' }} onClick={() => { goTab(detailService ? 'services' : 'products'); closeDetail() }}>
                  {detailService ? 'Services' : 'Shop'}
                </span>
                {' / '}
                <span style={{ color: brand, fontWeight: 700 }}>{detailService ? detailService.name : detailProduct.name}</span>
              </div>
              <button onClick={closeDetail}
                style={{ background: '#E4EEEA', border: 'none', borderRadius: '50%', width: 30, height: 30, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 16, flexShrink: 0 }}>âœ•</button>
            </div>

            <div style={{ overflowY: 'auto', flex: 1 }}>

              {/* â”€â”€ SERVICE DETAIL â”€â”€ */}
              {detailService && (
                <div style={{ padding: '20px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 14, marginBottom: 16 }}>
                    <div style={{ width: 64, height: 64, borderRadius: 16, background: `linear-gradient(135deg,${brand}22,${brand}44)`, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 30, flexShrink: 0 }}>
                      {getCatEmoji(detailService.category || 'other')}
                    </div>
                    <div>
                      <h2 style={{ fontFamily: 'Playfair Display,serif', fontSize: 20, color: '#1a1a1f', margin: 0 }}>{detailService.name}</h2>
                      <div style={{ fontSize: 12, color: '#52635E', textTransform: 'uppercase', letterSpacing: '.06em', marginTop: 2 }}>{detailService.category || 'other'}</div>
                    </div>
                  </div>

                  {detailService.description && (
                    <p style={{ fontSize: 14, color: '#10201C', lineHeight: 1.7, margin: '0 0 16px' }}>{detailService.description}</p>
                  )}

                  <div style={{ display: 'flex', gap: 10, marginBottom: 20 }}>
                    <div style={{ flex: 1, background: '#FAFAF8', borderRadius: 12, padding: '12px', textAlign: 'center' }}>
                      <div style={{ fontSize: 11, color: '#52635E', fontWeight: 700 }}>DURATION</div>
                      <div style={{ fontSize: 16, fontWeight: 800, color: '#1a1a1f', marginTop: 2 }}>â± {detailService.duration_minutes} min</div>
                    </div>
                    <div style={{ flex: 1, background: '#FAFAF8', borderRadius: 12, padding: '12px', textAlign: 'center' }}>
                      <div style={{ fontSize: 11, color: '#52635E', fontWeight: 700 }}>PRICE</div>
                      <div style={{ fontSize: 16, fontWeight: 800, color: brand, fontFamily: 'Playfair Display,serif', marginTop: 2 }}>{fmtPrice(detailService.price_kes, shop.currency)}</div>
                    </div>
                  </div>

                  <a href={`${bookingUrl}?service=${encodeURIComponent(detailService.name)}`}
                    style={{ display: 'block', width: '100%', padding: '14px', borderRadius: 14, background: `linear-gradient(135deg,${brand},${brand}cc)`, color: '#fff', fontWeight: 800, fontSize: 15, textDecoration: 'none', textAlign: 'center', boxSizing: 'border-box', boxShadow: `0 4px 16px ${brand}44` }}>
                    ðŸ“… Book This Service
                  </a>

                  {relatedServices.length > 0 && (
                    <div style={{ marginTop: 28 }}>
                      <div style={{ fontSize: 12, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '.08em', color: '#52635E', marginBottom: 12 }}>You may also like</div>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                        {relatedServices.map(rs => (
                          <div key={rs.id} onClick={() => openDetail('service', rs)}
                            style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: '#FAFAF8', borderRadius: 12, padding: '12px 14px', cursor: 'pointer' }}>
                            <div>
                              <div style={{ fontWeight: 700, fontSize: 13, color: '#1a1a1f' }}>{rs.name}</div>
                              <div style={{ fontSize: 11, color: '#52635E' }}>{rs.duration_minutes} min</div>
                            </div>
                            <div style={{ fontWeight: 800, fontSize: 13, color: brand }}>{fmtPrice(rs.price_kes, shop.currency)}</div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* â”€â”€ PRODUCT DETAIL â”€â”€ */}
              {detailProduct && (() => {
                const imgUrl = detailProduct.images?.length
                  ? `${PB_URL}/api/files/${detailProduct.collectionId}/${detailProduct.id}/${detailProduct.images[0]}?thumb=800x800`
                  : null
                const outOfStock = detailProduct.track_inventory && detailProduct.stock_qty === 0
                const inCart = cart.find(i => i.id === detailProduct.id)
                return (
                  <div>
                    <div onClick={() => imgUrl && setImgModal(imgUrl)}
                      style={{ height: 220, background: imgUrl ? `url(${imgUrl}) center/cover no-repeat` : `linear-gradient(135deg,${brand}18,${brand}33)`, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 60, cursor: imgUrl ? 'zoom-in' : 'default' }}>
                      {!imgUrl && (<span style={{ fontFamily: 'Playfair Display,serif', fontSize: 56, fontWeight: 700, color: brand, opacity: .55 }}>{(detailProduct.name || '?').replace(/[^A-Za-z0-9 ]/g, '').split(/\s+/).filter(Boolean).map(w => w[0]).join('').slice(0, 2).toUpperCase() || '?'}</span>)}
                    </div>
                    <div style={{ padding: '20px' }}>
                      <div style={{ fontSize: 12, color: '#52635E', textTransform: 'uppercase', letterSpacing: '.06em', marginBottom: 4 }}>{resolveCategoryName(detailProduct) || 'Uncategorized'}</div>
                      <h2 style={{ fontFamily: 'Playfair Display,serif', fontSize: 20, color: '#1a1a1f', margin: '0 0 4px' }}>{detailProduct.name}</h2>
                      {detailProduct.brand && <div style={{ fontSize: 13, color: '#52635E', marginBottom: 12 }}>{detailProduct.brand}</div>}
                      {detailProduct.description && (
                        <p style={{ fontSize: 14, color: '#10201C', lineHeight: 1.7, margin: '0 0 16px' }}>{detailProduct.description}</p>
                      )}

                      <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 18 }}>
                        <div style={{ fontWeight: 800, fontSize: 22, color: brand, fontFamily: 'Playfair Display,serif' }}>{fmtPrice(detailProduct.price_kes, shop.currency)}</div>
                        {detailProduct.compare_price_kes > detailProduct.price_kes && (
                          <div style={{ fontSize: 14, color: '#52635E', textDecoration: 'line-through' }}>{fmtPrice(detailProduct.compare_price_kes, shop.currency)}</div>
                        )}
                        {outOfStock && <span style={{ background: '#fee2e2', color: '#dc2626', fontSize: 11, fontWeight: 800, padding: '3px 9px', borderRadius: 8 }}>Out of stock</span>}
                      </div>

                      {!outOfStock && (
                        <button onClick={() => addToCart(detailProduct)}
                          style={{ width: '100%', padding: '14px', borderRadius: 14, border: 'none', background: inCart ? '#f0fdf4' : `linear-gradient(135deg,${brand},${brand}cc)`, color: inCart ? '#059669' : '#fff', fontWeight: 800, fontSize: 15, cursor: 'pointer', boxShadow: inCart ? 'none' : `0 4px 16px ${brand}44` }}>
                          {inCart ? `âœ“ In cart (${inCart.qty})` : 'ðŸ›’ Add to Cart'}
                        </button>
                      )}

                      {relatedProducts.length > 0 && (
                        <div style={{ marginTop: 28 }}>
                          <div style={{ fontSize: 12, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '.08em', color: '#52635E', marginBottom: 12 }}>You may also like</div>
                          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2,1fr)', gap: 10 }}>
                            {relatedProducts.map(rp => {
                              const rImg = rp.images?.length
                                ? `${PB_URL}/api/files/${rp.collectionId}/${rp.id}/${rp.images[0]}?thumb=400x400`
                                : null
                              return (
                                <div key={rp.id} onClick={() => openDetail('product', rp)}
                                  style={{ background: '#FAFAF8', borderRadius: 12, overflow: 'hidden', cursor: 'pointer' }}>
                                  <div style={{ height: 80, background: rImg ? `url(${rImg}) center/cover no-repeat` : `linear-gradient(135deg,${brand}18,${brand}33)`, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 24 }}>
                                    {!rImg && 'ðŸ›ï¸'}
                                  </div>
                                  <div style={{ padding: '8px 10px' }}>
                                    <div style={{ fontWeight: 700, fontSize: 12, color: '#1a1a1f', lineHeight: 1.3 }}>{rp.name}</div>
                                    <div style={{ fontWeight: 800, fontSize: 12, color: brand, marginTop: 2 }}>{fmtPrice(rp.price_kes, shop.currency)}</div>
                                  </div>
                                </div>
                              )
                            })}
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                )
              })()}

            </div>
          </div>
        </div>
      )}

      {/* â•â• CART DRAWER â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â• */}
      {cartOpen && (
        <div onClick={e => e.target === e.currentTarget && setCartOpen(false)}
          style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.48)', zIndex: 500, display: 'flex', alignItems: 'flex-end', justifyContent: 'center' }}>
          <div className="slide-up" style={{ background: '#fff', borderRadius: '20px 20px 0 0', width: '100%', maxWidth: 640, maxHeight: '85vh', overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>

            {/* Drawer header */}
            <div style={{ padding: '16px 20px', borderBottom: '1px solid #D5DEDA', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexShrink: 0 }}>
              <div style={{ fontFamily: 'Playfair Display,serif', fontSize: 18, fontWeight: 700, color: '#10201C' }}><Ico n="cart" s={18} c={brand} /> Your Cart</div>
              <button aria-label="Close cart" onClick={() => setCartOpen(false)}
                style={{ background: '#E4EEEA', border: 'none', borderRadius: '50%', width: 30, height: 30, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 16 }}>âœ•</button>
            </div>

            {/* Cart items */}
            <div style={{ overflowY: 'auto', flex: 1, padding: '12px 20px' }}>
              {cart.length === 0 ? (
                <div style={{ textAlign: 'center', padding: '32px 0', color: '#52635E' }}>
                  <div style={{ marginBottom: 10 }}><Ico n="cart" s={36} c="#52635E" /></div>
                  <div>Your cart is empty</div>
                </div>
              ) : cart.map(item => (
                <div key={item.id} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '12px 0', borderBottom: '1px solid #E4EEEA' }}>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontWeight: 700, fontSize: 14, color: '#1a1a1f' }}>{item.name}</div>
                    <div style={{ fontSize: 12, color: brand, fontWeight: 700 }}>{fmtPrice(item.price_kes, shop.currency)} each</div>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
                    <button aria-label="Decrease quantity" onClick={() => updateQty(item.id, -1)} style={{ width: 28, height: 28, borderRadius: '50%', border: '1.5px solid #D5DEDA', background: '#fff', cursor: 'pointer', fontWeight: 700, fontSize: 16, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>âˆ’</button>
                    <span style={{ fontWeight: 700, minWidth: 20, textAlign: 'center' }}>{item.qty}</span>
                    <button aria-label="Increase quantity" onClick={() => updateQty(item.id, +1)} style={{ width: 28, height: 28, borderRadius: '50%', border: 'none', background: brand, color: '#fff', cursor: 'pointer', fontWeight: 700, fontSize: 16, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>+</button>
                  </div>
                  <div style={{ fontWeight: 800, fontSize: 14, color: '#1a1a1f', minWidth: 70, textAlign: 'right' }}>{fmtPrice(item.price_kes * item.qty, shop.currency)}</div>
                  <button aria-label="Remove item" onClick={() => removeFromCart(item.id)} style={{ background: '#fee2e2', border: 'none', borderRadius: 6, width: 26, height: 26, cursor: 'pointer', fontSize: 12, display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#dc2626', flexShrink: 0 }}>âœ•</button>
                </div>
              ))}
            </div>

            {/* Cart footer */}
            {cart.length > 0 && (
              <div style={{ padding: '14px 20px', borderTop: '1px solid #D5DEDA', flexShrink: 0, paddingBottom: 'calc(14px + env(safe-area-inset-bottom,0px))' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 14, fontSize: 16, fontWeight: 800, color: '#1a1a1f' }}>
                  <span>Total</span>
                  <span style={{ color: brand }}>{fmtPrice(cartTotal, shop.currency)}</span>
                </div>
                <textarea value={orderNote} onChange={e => setOrderNote(e.target.value.slice(0, 300))} rows={2} aria-label="Note for the shop" placeholder="Note for the shop (delivery area, pickup time...)" style={{ width: '100%', boxSizing: 'border-box', padding: '10px 12px', borderRadius: 12, border: '1.5px solid #D5DEDA', fontSize: 13, fontFamily: 'Nunito,sans-serif', marginBottom: 12, resize: 'none', outline: 'none' }} />
                <a href={`https://wa.me/${waPhone}?text=${encodeURIComponent(buildWhatsAppOrder(cart, shop, bookingUrl, orderNote))}`}
                  target="_blank" rel="noopener noreferrer"
                  style={{ display: 'block', width: '100%', padding: '14px', borderRadius: 14, background: '#25D366', color: '#fff', fontWeight: 800, fontSize: 15, textDecoration: 'none', textAlign: 'center', boxSizing: 'border-box' }}>
                  <Ico n="chat" s={16} c="#fff" /> Order via WhatsApp
                </a>
                <div style={{ textAlign: 'center', fontSize: 11, color: '#52635E', marginTop: 8 }}>
                  Your order will be sent to {shop.name} on WhatsApp for confirmation
                </div>
              </div>
            )}
          </div>
        </div>
      )}

     {/* â•â• LEAVE A REVIEW MODAL â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â• */}
      {reviewModalOpen && (
        <div onClick={e => e.target === e.currentTarget && !savingReview && setReviewModalOpen(false)}
          style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.48)', zIndex: 700, display: 'flex', alignItems: 'flex-end', justifyContent: 'center' }}>
          <div className="slide-up" style={{ background: '#fff', borderRadius: '20px 20px 0 0', width: '100%', maxWidth: 640, maxHeight: '90vh', overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
            <div style={{ padding: '16px 20px', borderBottom: '1px solid #D5DEDA', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexShrink: 0 }}>
              <div style={{ fontFamily: 'Playfair Display,serif', fontSize: 18, fontWeight: 700, color: '#10201C' }}>âœï¸ Write a Review</div>
              <button aria-label="Close review form" onClick={() => !savingReview && setReviewModalOpen(false)}
                style={{ background: '#E4EEEA', border: 'none', borderRadius: '50%', width: 30, height: 30, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 16 }}>âœ•</button>
            </div>
            <div style={{ overflowY: 'auto', flex: 1, padding: '20px', paddingBottom: 'calc(20px + env(safe-area-inset-bottom,0px))' }}>
              {reviewSubmitted ? (
                <div style={{ textAlign: 'center', padding: '32px 0' }}>
                  <div style={{ fontSize: 48, marginBottom: 12 }}>ðŸŽ‰</div>
                  <div style={{ fontWeight: 700, fontSize: 16, color: '#1a1a1f', marginBottom: 6 }}>Thank you!</div>
                  <p style={{ fontSize: 13, color: '#52635E', margin: '0 0 16px' }}>Your review has been sent to {shop.name} for approval.</p>
                  {reviewNudgeUrl && (
                    <a href={reviewNudgeUrl} target="_blank" rel="noopener noreferrer"
                      style={{ display: 'inline-flex', alignItems: 'center', gap: 7, padding: '10px 18px', borderRadius: 12, background: '#25D366', color: '#fff', fontWeight: 700, fontSize: 13, textDecoration: 'none' }}>
                      ðŸ’¬ Didn't open? Notify {shop.name} on WhatsApp
                    </a>
                  )}
                </div>
              ) : (
                <form onSubmit={submitReview} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                  <div>
                    <label style={{ fontSize: 12, fontWeight: 700, color: '#52635E', display: 'block', marginBottom: 6 }}>Your Name</label>
                    <input required value={reviewForm.customer_name} onChange={e => setReviewForm(f => ({ ...f, customer_name: e.target.value }))}
                      style={{ width: '100%', padding: '11px 14px', borderRadius: 10, border: '1.5px solid #D5DEDA', fontSize: 14, fontFamily: 'Nunito,sans-serif', boxSizing: 'border-box', outline: 'none' }} />
                  </div>
<div>
                    <label style={{ fontSize: 12, fontWeight: 700, color: '#52635E', display: 'block', marginBottom: 6 }}>Rating</label>
                    <div style={{ display: 'flex', gap: 4 }}>
                      {[1,2,3,4,5].map(n => (
                        <button key={n} type="button"
                          onClick={() => setReviewForm(f => ({ ...f, rating: n }))}
                          onMouseEnter={() => setHoverRating(n)}
                          onMouseLeave={() => setHoverRating(0)}
                          style={{ fontSize: 30, background: 'none', border: 'none', cursor: 'pointer', padding: 2, transition: 'transform .12s, color .12s', transform: n === (hoverRating || reviewForm.rating) ? 'scale(1.15)' : 'scale(1)', color: n <= (hoverRating || reviewForm.rating) ? '#d97706' : '#D5DEDA' }}>â˜…</button>
                      ))}
                    </div>
                    <div style={{ fontSize: 12, fontWeight: 700, color: '#d97706', marginTop: 6, minHeight: 16 }}>
                      {RATING_LABELS[hoverRating || reviewForm.rating] || ''}
                    </div>
                  </div>                  <div>
                    <label style={{ fontSize: 12, fontWeight: 700, color: '#52635E', display: 'block', marginBottom: 6 }}>Your Review</label>
                    <textarea required rows={4} value={reviewForm.review_text} onChange={e => setReviewForm(f => ({ ...f, review_text: e.target.value }))}
                      placeholder="Tell others about your experienceâ€¦"
                      style={{ width: '100%', padding: '11px 14px', borderRadius: 10, border: '1.5px solid #D5DEDA', fontSize: 14, fontFamily: 'Nunito,sans-serif', boxSizing: 'border-box', outline: 'none', resize: 'vertical' }} />
                  </div>
                  <button type="submit" disabled={savingReview}
                    style={{ width: '100%', padding: '14px', borderRadius: 14, border: 'none', background: savingReview ? '#D5DEDA' : `linear-gradient(135deg,${brand},${brand}cc)`, color: '#fff', fontWeight: 800, fontSize: 15, cursor: savingReview ? 'wait' : 'pointer' }}>
                    {savingReview ? 'Submittingâ€¦' : 'Submit Review'}
                  </button>
                </form>
              )}
            </div>
          </div>
        </div>
      )}

      {/* â•â• GALLERY LIGHTBOX (full detail modal) â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â• */}
      {galleryModal && (
        <div onClick={e => e.target === e.currentTarget && setGalleryModal(null)}
          style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.92)', zIndex: 620, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '20px 16px' }}>
          <button aria-label="Close photo" onClick={() => setGalleryModal(null)}
            style={{ position: 'absolute', top: 16, right: 16, background: 'rgba(255,255,255,.15)', border: 'none', borderRadius: '50%', width: 36, height: 36, color: '#fff', cursor: 'pointer', fontSize: 18, display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 5 }}>âœ•</button>

          <img src={galleryModal.url} alt={galleryModal.caption || 'Gallery'}
            className="scale-in"
            style={{ maxWidth: '100%', maxHeight: '70vh', borderRadius: 14, objectFit: 'contain', display: 'block' }} />

          {/* Info card below the photo */}
          <div className="scale-in" style={{ marginTop: 16, background: 'rgba(255,255,255,.1)', backdropFilter: 'blur(10px)', borderRadius: 16, padding: '14px 18px', width: '100%', maxWidth: 480 }}>
            {galleryModal.caption && (
              <div style={{ fontWeight: 700, fontSize: 15, color: '#fff', marginBottom: galleryModal.serviceName ? 6 : 0 }}>{galleryModal.caption}</div>
            )}
            {galleryModal.serviceName && (
              <div style={{ fontSize: 13, color: `${brand}dd`, fontWeight: 700, marginBottom: 12 }}>ðŸ’… {galleryModal.serviceName}</div>
            )}
            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
              {galleryModal.serviceName && waPhone ? (
                <a href={`https://wa.me/${waPhone}?text=${encodeURIComponent(`Hi ${shop.name}! I love this look from your gallery ðŸ˜\n\nService: ${galleryModal.serviceName}${galleryModal.caption ? `\nLook: ${galleryModal.caption}` : ''}\n\nCan I book this?`)}`}
                  target="_blank" rel="noopener noreferrer"
                  style={{ flex: 1, padding: '11px', borderRadius: 12, background: '#25D366', color: '#fff', fontWeight: 800, fontSize: 14, textDecoration: 'none', textAlign: 'center' }}>
                  ðŸ’¬ Request This Look
                </a>
              ) : null}
              {canBook && (<a href={bookingUrl}
                style={{ flex: 1, padding: '11px', borderRadius: 12, background: `linear-gradient(135deg,${brand},${brand}cc)`, color: '#fff', fontWeight: 800, fontSize: 14, textDecoration: 'none', textAlign: 'center' }}>
                <Ico n="clock" s={14} c="#fff" /> Book Now
              </a>)}
            </div>
          </div>
        </div>
      )}

      {/* â•â• IMAGE LIGHTBOX â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â• */}
      {imgModal && (
        <div onClick={() => setImgModal(null)}
          style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.88)', zIndex: 600, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16, cursor: 'zoom-out' }}>
          <img src={imgModal} alt="Product" className="scale-in"
            style={{ maxWidth: '100%', maxHeight: '90vh', borderRadius: 12, objectFit: 'contain' }} />
          <button aria-label="Close photo" onClick={() => setImgModal(null)}
            style={{ position: 'absolute', top: 16, right: 16, background: 'rgba(255,255,255,.18)', border: 'none', borderRadius: '50%', width: 36, height: 36, color: '#fff', cursor: 'pointer', fontSize: 18, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>âœ•</button>
        </div>
      )}

    </div>
  )
}
