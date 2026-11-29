import { useEffect, useMemo, useState } from 'react'
import { apiFetch } from '../../../services/api'
import { useAuth } from '../../../contexts/AuthContext'

const TRANG_THAI_LABEL = {
  CHUA_DOI_SOAT: 'Chưa đối soát',
  MATCHED: 'Khớp',
  PARTIAL: 'Khớp một phần',
  MISMATCH: 'Lệch',
  RECONCILED: 'Đã đối soát',
}

const TEN_BUOC = {
  a: 'Kiểm tra Nhà cung cấp khớp PO tham chiếu',
  b: 'Kiểm tra ánh xạ SKU NCC sang dòng hàng PO',
  c: 'Đối chiếu số lượng Hóa đơn với PO và Phiếu nhập kho (GRN)',
  d: 'Đối chiếu đơn giá trong ngưỡng dung sai',
  e: 'Kiểm tra tổng tiền, thuế VAT và khoản trừ cọc',
  f: 'Đối chiếu Tên & MST Đơn vị mua trên Hóa đơn / Phiếu kho',
}

function isPlainNumber(str) {
  if (str === null || str === undefined) return false
  const s = String(str).trim()
  return /^-?\d+(\.\d+)?$/.test(s)
}

function fmtNum(val) {
  const n = Number(val)
  if (!Number.isFinite(n)) return String(val ?? '0')
  return n.toLocaleString('vi-VN', { maximumFractionDigits: 2 })
}

function fmtMoney(val) {
  return `${fmtNum(val)} ₫`
}

/**
 * Chuẩn hóa hiển thị cho cả bản ghi đối soát mới và bản ghi cũ trong DB
 * (tránh hiển thị ID thô "1", "0", "100.00", "—" ở bước đơn giá, hay "115500000.00").
 */
function formatMatchingStep(step, detail, poDetail, grnsForPo, nccMap, config) {
  let vHd = step.gia_tri_hoa_don ?? ''
  let vRef = step.gia_tri_tham_chieu ?? ''
  let lyDo = step.ly_do || ''

  const hdLines = detail?.dong || []
  const poLines = poDetail?.dong || []
  const poLineMap = Object.fromEntries(poLines.map((d) => [Number(d.id), d]))
  const dsPct = Number(config?.dung_sai_don_gia_pct ?? 2)

  if (step.ma_buoc === 'a') {
    if (isPlainNumber(vHd)) {
      const ncc = nccMap[Number(vHd)]
      vHd = ncc ? `${ncc.ten}${ncc.mst ? ` (MST: ${ncc.mst})` : ''}` : `NCC #${vHd}`
    }
    if (isPlainNumber(vRef)) {
      const ncc = nccMap[Number(vRef)]
      vRef = ncc ? `${ncc.ten}${ncc.mst ? ` (MST: ${ncc.mst})` : ''}` : `NCC #${vRef}`
    }
  } else if (step.ma_buoc === 'b') {
    if (isPlainNumber(vHd)) {
      const unmappedCount = Number(vHd)
      const total = hdLines.length
      const skus = hdLines.map((d) => d.ma_sku_ncc).filter(Boolean)
      if (unmappedCount === 0 && total > 0) {
        vHd = `Đã ánh xạ ${total}/${total} dòng${skus.length ? ` (${skus.join(', ')})` : ''}`
      } else if (unmappedCount > 0) {
        vHd = `Chưa ánh xạ ${unmappedCount}/${total} dòng`
      }
    }
    if (isPlainNumber(vRef)) {
      const poSkus = poLines.map((d) => d.ma_sku).filter(Boolean)
      vRef = poLines.length
        ? `${poLines.length} dòng PO (${poSkus.join(', ')})`
        : 'Yêu cầu ánh xạ đủ dòng hàng PO'
    }
  } else if (step.ma_buoc === 'c') {
    if (isPlainNumber(vHd)) {
      vHd = `${fmtNum(vHd)} đơn vị`
    }
    if (isPlainNumber(vRef)) {
      const totalPoQty = poLines.reduce((s, d) => s + Number(d.so_luong_dat || 0), 0)
      if (poDetail?.loai_po === 'DICH_VU') {
        vRef = `PO Dịch vụ: ${fmtNum(vRef)} đơn vị (bỏ qua GRN)`
      } else if (totalPoQty > 0) {
        vRef = `Nhập kho đạt: ${fmtNum(vRef)} / Đặt PO: ${fmtNum(totalPoQty)}`
      } else {
        vRef = `${fmtNum(vRef)} đơn vị`
      }
    }
  } else if (step.ma_buoc === 'd') {
    if (!vHd && hdLines.length > 0) {
      vHd = hdLines
        .map((d) => `${d.ma_sku_ncc ? `${d.ma_sku_ncc}: ` : ''}${fmtMoney(d.don_gia)}`)
        .join(' | ')
    }
    if (!vRef) {
      if (poLines.length > 0) {
        vRef = poLines
          .map((p) => {
            const pg = Number(p.don_gia || 0)
            const maxAllow = pg * (1 + dsPct / 100)
            return `${p.ma_sku ? `${p.ma_sku}: ` : ''}${fmtMoney(pg)} (±${fmtNum(dsPct)}%, tối đa ${fmtMoney(maxAllow)})`
          })
          .join(' | ')
      } else if (hdLines.length > 0 && poLineMap) {
        vRef = `Dung sai cho phép: ±${fmtNum(dsPct)}%`
      } else {
        vRef = `Dung sai cho phép: ±${fmtNum(dsPct)}%`
      }
    }
    // Làm gọn phần trăm như "2.00%" -> "2%" trong lý do cũ nếu có
    if (lyDo) {
      lyDo = lyDo.replace(/(\d+)\.00%/g, '$1%')
    } else if (step.dat) {
      lyDo = `Hợp lệ (trong dung sai ±${fmtNum(dsPct)}%)`
    }
  } else if (step.ma_buoc === 'e') {
    if (isPlainNumber(vHd)) {
      if (detail) {
        const coc = Number(detail.tien_coc_tru || 0)
        vHd =
          `${fmtMoney(vHd)} (Trước VAT: ${fmtMoney(detail.tong_truoc_vat)} + VAT: ${fmtMoney(detail.vat)}` +
          (coc > 0 ? ` - Cọc: ${fmtMoney(coc)})` : ')')
      } else {
        vHd = fmtMoney(vHd)
      }
    }
    if (isPlainNumber(vRef)) {
      const tongDong = hdLines.reduce((s, d) => s + Number(d.thanh_tien || 0), 0)
      const vatVal = Number(detail?.vat || 0)
      const cocVal = Number(detail?.tien_coc_tru || 0)
      const cocPo = Number(poDetail?.tien_coc || 0)
      if (detail && hdLines.length > 0) {
        vRef =
          `${fmtMoney(vRef)} (Tổng dòng: ${fmtMoney(tongDong)} + VAT: ${fmtMoney(vatVal)}` +
          (cocVal > 0 || cocPo > 0
            ? ` - Cọc trừ: ${fmtMoney(cocVal)} / Cọc PO: ${fmtMoney(cocPo)})`
            : ')')
      } else {
        vRef = fmtMoney(vRef)
      }
    }
  } else if (step.ma_buoc === 'f') {
    // Nếu bản ghi cũ chưa kèm thông tin Phiếu kho liên kết thì hiển thị bổ sung
    if (vHd && !vHd.includes('Kho:') && grnsForPo?.length > 0) {
      const grnSummary = grnsForPo
        .filter((k) => k.ten_don_vi || k.mst_don_vi)
        .map((k) => `${k.so_phieu}: ${k.ten_don_vi || '—'}${k.mst_don_vi ? ` (MST: ${k.mst_don_vi})` : ''}`)
        .join('; ')
      if (grnSummary) {
        vHd = `${vHd.startsWith('HĐ:') ? vHd : `HĐ: ${vHd}`} || Kho: ${grnSummary}`
      }
    }
  }

  return {
    vHd: vHd || '—',
    vRef: vRef || '—',
    lyDo: lyDo || 'Hợp lệ',
  }
}

export default function MatchingPage() {
  const { user } = useAuth()
  const [invoices, setInvoices] = useState([])
  const [suppliers, setSuppliers] = useState([])
  const [pos, setPos] = useState([])
  const [grns, setGrns] = useState([])
  const [filterStatus, setFilterStatus] = useState('')
  const [sortBy, setSortBy] = useState('date_desc')
  const [poDetailsCache, setPoDetailsCache] = useState({})
  const [config, setConfig] = useState(null)
  const [companyInfo, setCompanyInfo] = useState(null)
  const [selectedDetail, setSelectedDetail] = useState(null)
  const [matchingId, setMatchingId] = useState(null)
  const [confirmingId, setConfirmingId] = useState(null)
  const [isBatchMatching, setIsBatchMatching] = useState(false)
  const [msg, setMsg] = useState(null)

  const canMatch = ['KE_TOAN_AP', 'TOAN_QUYEN'].includes(user?.vai_tro)

  const nccMap = Object.fromEntries(suppliers.map((s) => [s.id, s]))
  const poMap = Object.fromEntries(pos.map((p) => [p.id, p]))

  async function ensurePoDetail(pid) {
    if (!pid) return null
    if (poDetailsCache[pid]) return poDetailsCache[pid]
    try {
      const detail = await apiFetch(`/po/${pid}`)
      setPoDetailsCache((prev) => ({ ...prev, [pid]: detail }))
      return detail
    } catch {
      return null
    }
  }

  async function loadData() {
    try {
      const [hdList, cfg, nccList, poList, grnList, cty] = await Promise.all([
        apiFetch('/hoa-don'),
        apiFetch('/cau-hinh/hien-hanh').catch(() => null),
        apiFetch('/nha-cung-cap').catch(() => []),
        apiFetch('/po').catch(() => []),
        apiFetch('/phieu-kho').catch(() => []),
        apiFetch('/cong-ty').catch(() => null),
      ])
      setInvoices(hdList)
      setConfig(cfg)
      setSuppliers(nccList)
      setPos(poList)
      setGrns(grnList)
      setCompanyInfo(cty)
      if (hdList.length > 0) {
        const targetId =
          selectedDetail && hdList.some((h) => h.id === selectedDetail.id)
            ? selectedDetail.id
            : hdList[0].id
        await viewInvoiceMatching(targetId)
      }
    } catch (e) {
      setMsg({ type: 'error', text: e.message })
    }
  }

  useEffect(() => {
    loadData()
  }, [])

  async function viewInvoiceMatching(id) {
    try {
      const detail = await apiFetch(`/hoa-don/${id}`)
      setSelectedDetail(detail)
      if (detail?.po_id) {
        await ensurePoDetail(detail.po_id)
      }
    } catch (e) {
      setMsg({ type: 'error', text: e.message })
    }
  }

  async function runMatching(id) {
    if (matchingId === id || isBatchMatching) return
    setMsg(null)
    setMatchingId(id)
    const t0 = performance.now()
    try {
      const res = await apiFetch(`/hoa-don/${id}/doi-soat`, { method: 'POST' })
      const elapsedMs = Math.max(1, Math.round(performance.now() - t0))
      const label = TRANG_THAI_LABEL[res.ket_qua] || res.ket_qua
      const tt = res.tong_hop_thanh_toan
      let extraNote = ''
      if (res.ket_qua === 'PARTIAL' && tt) {
        const slKho = Number(tt.so_luong_kho_dat || 0)
        const slPo = Number(tt.so_luong_po_dat || 0)
        const canThem = Number(tt.con_can_thanh_toan_them || 0)
        if (slKho >= slPo && canThem > 0) {
          extraNote = ` — Kho đã nhận đủ ${fmtNum(slKho)}/${fmtNum(slPo)} đơn vị (${fmtMoney(tt.muc_phai_tra_theo_kho)}), vui lòng chốt đợt này và tải thêm Hóa đơn đợt bổ sung (${fmtMoney(canThem)})!`
        } else {
          extraNote = ` — Đủ điều kiện thanh toán đợt này: ${fmtMoney(tt.tien_hoa_don_nay)}`
        }
      } else if (res.ket_qua === 'MATCHED' && tt && Number(tt.tien_da_doi_soat_dot_truoc || 0) > 0) {
        extraNote = ` — Tổng thanh toán lũy kế PO đạt đủ ${fmtMoney(tt.tong_thanh_toan_luy_ke_po)}`
      }
      setMsg({
        type: res.ket_qua === 'MISMATCH' ? 'error' : 'success',
        text: `Kết quả đối soát Hóa đơn #${id}: ${label}${res.lech_lon ? ` (Lệch lớn: ${Number(res.muc_lech_tien).toLocaleString('vi-VN')} ₫)` : ''}${extraNote} — ${elapsedMs}ms`,
      })
      const [hdList, poList, grnList] = await Promise.all([
        apiFetch('/hoa-don'),
        apiFetch('/po').catch(() => pos),
        apiFetch('/phieu-kho').catch(() => grns),
      ])
      setInvoices(hdList)
      setPos(poList)
      setGrns(grnList)
      await viewInvoiceMatching(id)
    } catch (err) {
      setMsg({ type: 'error', text: err.message })
    } finally {
      setMatchingId(null)
    }
  }

  async function runBatchMatching() {
    if (isBatchMatching || matchingId !== null) return
    setMsg(null)
    setIsBatchMatching(true)
    const t0 = performance.now()
    try {
      const res = await apiFetch('/hoa-don/doi-soat-hang-loat', {
        method: 'POST',
        body: JSON.stringify({}),
      })
      const elapsedMs = res.thoi_gian_ms ?? Math.max(1, Math.round(performance.now() - t0))
      const hdList = await apiFetch('/hoa-don')
      setInvoices(hdList)
      if (selectedDetail && (res.ket_qua || []).some((x) => x.hoa_don_id === selectedDetail.id)) {
        await viewInvoiceMatching(selectedDetail.id)
      }
      setMsg({
        type: res.mismatch > 0 ? 'error' : 'success',
        text: `Đã đối soát hàng loạt ${res.tong_xu_ly} hóa đơn trong ${elapsedMs}ms — Khớp: ${res.matched}, Khớp một phần: ${res.partial}, Lệch: ${res.mismatch}`,
      })
    } catch (err) {
      setMsg({ type: 'error', text: err.message })
    } finally {
      setIsBatchMatching(false)
    }
  }

  async function confirmReconciled(id) {
    if (confirmingId === id || isBatchMatching) return
    setMsg(null)
    setConfirmingId(id)
    try {
      await apiFetch(`/hoa-don/${id}/xac-nhan`, { method: 'POST' })
      setMsg({
        type: 'success',
        text: `Đã xác nhận hoàn tất đối soát và chốt thanh toán Hóa đơn #${id} thành công!`,
      })
      const [hdList, poList] = await Promise.all([
        apiFetch('/hoa-don'),
        apiFetch('/po').catch(() => pos),
      ])
      setInvoices(hdList)
      setPos(poList)
      await viewInvoiceMatching(id)
    } catch (err) {
      setMsg({ type: 'error', text: err.message })
    } finally {
      setConfirmingId(null)
    }
  }

  async function runGroupMatching(groupItems) {
    const targets = groupItems.filter((i) => i.trang_thai !== 'RECONCILED')
    if (!targets.length || matchingId !== null || isBatchMatching) return
    if (targets.length === 1) {
      await runMatching(targets[0].id)
      return
    }
    setMsg(null)
    const groupKey = `po-${targets[0].po_id}`
    setMatchingId(groupKey)
    const t0 = performance.now()
    try {
      let lastRes = null
      for (const item of targets) {
        lastRes = await apiFetch(`/hoa-don/${item.id}/doi-soat`, { method: 'POST' })
      }
      const elapsedMs = Math.max(1, Math.round(performance.now() - t0))
      const [hdList, poList, grnList] = await Promise.all([
        apiFetch('/hoa-don'),
        apiFetch('/po').catch(() => pos),
        apiFetch('/phieu-kho').catch(() => grns),
      ])
      setInvoices(hdList)
      setPos(poList)
      setGrns(grnList)
      const viewId =
        selectedDetail && groupItems.some((g) => g.id === selectedDetail.id)
          ? selectedDetail.id
          : targets[targets.length - 1].id
      await viewInvoiceMatching(viewId)

      const updatedSiblings = hdList.filter((h) => Number(h.po_id) === Number(targets[0].po_id))
      const totalSibSl = updatedSiblings.reduce((s, h) => s + Number(h.tong_so_luong || 0), 0)
      const poObj = poList.find((p) => Number(p.id) === Number(targets[0].po_id))
      const slPoTarget = Number(poObj?.tong_so_luong_dat || 0)
      const slKhoCurr = grnList
        .filter((g) => Number(g.po_id) === Number(targets[0].po_id))
        .reduce((s, g) => s + Number(g.tong_so_dat || 0), 0)
      const waitingGrn =
        updatedSiblings.some((h) => h.trang_thai === 'MISMATCH') &&
        updatedSiblings.some((h) => ['PARTIAL', 'MATCHED', 'RECONCILED'].includes(h.trang_thai)) &&
        slPoTarget > 0 &&
        totalSibSl <= slPoTarget &&
        slKhoCurr < totalSibSl

      const kq = lastRes?.ket_qua || 'MATCHED'
      const label = waitingGrn ? 'Khớp một phần — Đợt sau chưa nhập kho đủ hàng' : (TRANG_THAI_LABEL[kq] || kq)
      const tt = lastRes?.tong_hop_thanh_toan
      setMsg({
        type: kq === 'MISMATCH' && !waitingGrn ? 'error' : 'success',
        text: `Đã chạy đối soát cụm ${targets.length} đợt hóa đơn (${poObj?.so_po || `PO #${targets[0].po_id}`}): ${label}${
          tt ? ` — Phải trả theo kho hiện tại: ${fmtMoney(tt.muc_phai_tra_theo_kho)}` : ''
        } — ${elapsedMs}ms`,
      })
    } catch (err) {
      setMsg({ type: 'error', text: err.message })
    } finally {
      setMatchingId(null)
    }
  }

  async function confirmGroupReconciled(groupItems) {
    const targets = groupItems.filter((i) => i.trang_thai === 'MATCHED' || i.trang_thai === 'PARTIAL')
    if (!targets.length || confirmingId !== null || isBatchMatching) return
    if (targets.length === 1) {
      await confirmReconciled(targets[0].id)
      return
    }
    setMsg(null)
    const groupKey = `po-${targets[0].po_id}`
    setConfirmingId(groupKey)
    try {
      for (const item of targets) {
        await apiFetch(`/hoa-don/${item.id}/xac-nhan`, { method: 'POST' })
      }
      const [hdList, poList] = await Promise.all([
        apiFetch('/hoa-don'),
        apiFetch('/po').catch(() => pos),
      ])
      setInvoices(hdList)
      setPos(poList)
      const viewId =
        selectedDetail && groupItems.some((g) => g.id === selectedDetail.id)
          ? selectedDetail.id
          : targets[targets.length - 1].id
      await viewInvoiceMatching(viewId)
      setMsg({
        type: 'success',
        text: `Đã xác nhận hoàn tất đối soát và chốt thanh toán cho cả ${targets.length} đợt hóa đơn của ${poMap[targets[0].po_id]?.so_po || `PO #${targets[0].po_id}`}!`,
      })
    } catch (err) {
      setMsg({ type: 'error', text: err.message })
    } finally {
      setConfirmingId(null)
    }
  }

  const pendingCount = invoices.filter((inv) => inv.trang_thai === 'CHUA_DOI_SOAT').length
  const activePoDetail = selectedDetail?.po_id ? poDetailsCache[selectedDetail.po_id] || poMap[selectedDetail.po_id] : null
  const activeGrns = selectedDetail?.po_id ? grns.filter((k) => Number(k.po_id) === Number(selectedDetail.po_id)) : []

  // Tính nhanh mức tiền phải trả theo thực nhận kho (gồm VAT) cho từng PO để hiển thị ngay trên bảng danh sách
  const poPayableMap = useMemo(() => {
    const map = {}
    for (const po of pos) {
      const pid = Number(po.id)
      const poGrns = grns.filter((g) => Number(g.po_id) === pid)
      const poInvs = invoices.filter((i) => Number(i.po_id) === pid)
      const validInvs = poInvs.filter((i) => ['PARTIAL', 'MATCHED', 'RECONCILED'].includes(i.trang_thai))
      const refInvs = validInvs.length > 0 ? validInvs : poInvs

      const sumTv = refInvs.reduce((s, i) => s + Number(i.tong_truoc_vat || 0), 0)
      const sumVat = refInvs.reduce((s, i) => s + Number(i.vat || 0), 0)
      const vatRate = sumTv > 0 ? sumVat / sumTv : 0.1

      const slPo = Number(po.tong_so_luong_dat || 0)
      const slKho = po.loai_po === 'DICH_VU'
        ? slPo
        : poGrns.reduce((s, g) => s + Number(g.tong_so_dat || 0), 0)
      const slTuChoi = po.loai_po === 'DICH_VU'
        ? 0
        : poGrns.reduce((s, g) => s + Number(g.tong_so_tu_choi || 0), 0)

      // Chỉ điều chỉnh tỷ lệ đơn giá (VD +1.5% trong dung sai) khi hóa đơn đó bao phủ đủ 100% số lượng PO (tránh chia nhầm HĐ giao 1 đợt 500/1000)
      const poUnitRatio =
        validInvs.length === 1 &&
        Number(po.tong_tien || 0) > 0 &&
        slPo > 0 &&
        Number(validInvs[0].tong_so_luong || 0) === slPo
          ? Number(validInvs[0].tong_truoc_vat || 0) / Number(po.tong_tien)
          : 1

      const giaTriKhoTruocVat =
        po.loai_po === 'DICH_VU'
          ? Number(po.tong_tien || 0) * poUnitRatio
          : poGrns.reduce((s, g) => s + Number(g.tong_gia_tri || 0), 0) * poUnitRatio

      const cocPo = Number(po.tien_coc || 0)
      const coTruCoc = refInvs.some((i) => Number(i.tien_coc_tru || 0) > 0) || cocPo > 0
      const grossKho = Math.round(giaTriKhoTruocVat * (1 + vatRate))
      const mucPhaiTraKho = Math.max(
        0,
        grossKho - (coTruCoc && giaTriKhoTruocVat > 0 ? Math.min(cocPo, grossKho) : 0)
      )
      const tongHdHopLe = validInvs.reduce((s, i) => s + Number(i.tong_thanh_toan || 0), 0)
      const tongDaChot = poInvs
        .filter((i) => i.trang_thai === 'RECONCILED')
        .reduce((s, i) => s + Number(i.tong_thanh_toan || 0), 0)

      map[pid] = {
        slPo,
        slKho,
        slTuChoi,
        soDotKho: poGrns.length,
        soHdHopLe: validInvs.length,
        mucPhaiTraKho,
        tongHdHopLe,
        tongDaChot,
        conThieuHd: Math.max(0, mucPhaiTraKho - tongHdHopLe),
      }
    }
    return map
  }, [pos, grns, invoices])

  const displayedInvoices = useMemo(() => {
    const priorityPending = {
      CHUA_DOI_SOAT: 0,
      MISMATCH: 1,
      PARTIAL: 2,
      MATCHED: 3,
      RECONCILED: 4,
    }
    const priorityDone = {
      RECONCILED: 0,
      MATCHED: 1,
      PARTIAL: 2,
      MISMATCH: 3,
      CHUA_DOI_SOAT: 4,
    }
    const filtered = filterStatus ? invoices.filter((inv) => inv.trang_thai === filterStatus) : [...invoices]
    filtered.sort((a, b) => {
      if (sortBy === 'status_priority') {
        const diff = (priorityPending[a.trang_thai] ?? 9) - (priorityPending[b.trang_thai] ?? 9)
        if (diff !== 0) return diff
      } else if (sortBy === 'status_done') {
        const diff = (priorityDone[a.trang_thai] ?? 9) - (priorityDone[b.trang_thai] ?? 9)
        if (diff !== 0) return diff
      } else if (sortBy === 'date_asc') {
        const cmp = String(a.ngay_lap || '').localeCompare(String(b.ngay_lap || ''))
        if (cmp !== 0) return cmp
        return Number(a.id) - Number(b.id)
      } else if (sortBy === 'amount_desc') {
        const diff = Number(b.tong_thanh_toan || 0) - Number(a.tong_thanh_toan || 0)
        if (diff !== 0) return diff
      } else if (sortBy === 'amount_asc') {
        const diff = Number(a.tong_thanh_toan || 0) - Number(b.tong_thanh_toan || 0)
        if (diff !== 0) return diff
      } else if (sortBy === 'supplier_asc') {
        const na = nccMap[a.nha_cung_cap_id]?.ten || ''
        const nb = nccMap[b.nha_cung_cap_id]?.ten || ''
        const cmp = na.localeCompare(nb, 'vi')
        if (cmp !== 0) return cmp
      }
      const cmpDate = String(b.ngay_lap || '').localeCompare(String(a.ngay_lap || ''))
      if (cmpDate !== 0) return cmpDate
      return Number(b.id) - Number(a.id)
    })
    return filtered
  }, [invoices, filterStatus, sortBy, nccMap])

  // Gộp TẤT CẢ các hóa đơn thuộc cùng 1 PO thành 1 dòng cụm phân tầng Đợt 1, Đợt 2... (không bao giờ tách rời khi bấm đối soát)
  const groupedEntries = useMemo(() => {
    const entries = []
    const poGroupIndex = new Map()

    for (const inv of displayedInvoices) {
      const canGroup = inv.po_id != null
      if (canGroup && poGroupIndex.has(inv.po_id)) {
        entries[poGroupIndex.get(inv.po_id)].items.push(inv)
      } else {
        const idx = entries.length
        entries.push({
          key: canGroup ? `po-group-${inv.po_id}` : `inv-${inv.id}`,
          po_id: inv.po_id,
          items: [inv],
        })
        if (canGroup) poGroupIndex.set(inv.po_id, idx)
      }
    }

    for (const entry of entries) {
      if (entry.items.length > 1) {
        entry.items.sort(
          (a, b) =>
            String(a.ngay_lap || '').localeCompare(String(b.ngay_lap || '')) ||
            Number(a.id) - Number(b.id)
        )
      }
    }
    return entries
  }, [displayedInvoices])

  const activeBatchSiblings = useMemo(() => {
    if (!selectedDetail?.po_id) return []
    const siblings = invoices
      .filter((i) => Number(i.po_id) === Number(selectedDetail.po_id))
      .sort(
        (a, b) =>
          String(a.ngay_lap || '').localeCompare(String(b.ngay_lap || '')) ||
          Number(a.id) - Number(b.id)
      )
    return siblings.length > 1 ? siblings : []
  }, [invoices, selectedDetail])

  return (
    <section className="module-page">
      <div className="page-heading">
        <div>
          <h1>Đối soát 3 chiều</h1>
        </div>
        <div className="heading-actions" style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
          <select
            className="period-select"
            value={filterStatus}
            onChange={(e) => setFilterStatus(e.target.value)}
          >
            <option value="">Tất cả trạng thái</option>
            <option value="CHUA_DOI_SOAT">Chưa đối soát</option>
            <option value="MISMATCH">Lệch</option>
            <option value="PARTIAL">Khớp một phần</option>
            <option value="MATCHED">Khớp</option>
            <option value="RECONCILED">Đã đối soát</option>
          </select>

          <select
            className="period-select"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value)}
          >
            <option value="date_desc">Sắp xếp: Ngày lập mới nhất</option>
            <option value="date_asc">Sắp xếp: Ngày lập cũ nhất</option>
            <option value="status_priority">Sắp xếp: Trạng thái (Ưu tiên cần xử lý)</option>
            <option value="status_done">Sắp xếp: Trạng thái (Đã đối soát trước)</option>
            <option value="amount_desc">Sắp xếp: Tổng tiền cao → thấp</option>
            <option value="amount_asc">Sắp xếp: Tổng tiền thấp → cao</option>
            <option value="supplier_asc">Sắp xếp: Nhà cung cấp A → Z</option>
          </select>

          {canMatch && pendingCount > 0 && (
            <button
              className="button button-primary"
              type="button"
              onClick={runBatchMatching}
              disabled={isBatchMatching || matchingId !== null}
            >
              {isBatchMatching ? '⏳ Đang đối soát...' : `⚡ Đối soát tất cả (${pendingCount})`}
            </button>
          )}
          <button className="button button-secondary" type="button" onClick={loadData} disabled={isBatchMatching}>
            ↻ Làm mới
          </button>
        </div>
      </div>

      {(config?.id || companyInfo?.ten_cong_ty) && (
        <div
          style={{
            padding: '12px 18px',
            background: '#f8fafc',
            border: '1px solid #e2e8f0',
            borderRadius: 0,
            marginBottom: 20,
            fontSize: 13,
            lineHeight: 1.6,
          }}
        >
          {companyInfo?.ten_cong_ty && (
            <div>
              <strong style={{ color: '#0f172a', marginRight: 8 }}>Công ty Bên mua (chuẩn đối soát):</strong>
              <span style={{ color: '#1e293b' }}>
                <b>{companyInfo.ten_cong_ty}</b> — MST: <b>{companyInfo.mst}</b>
                {companyInfo.ma_cqt_quan_ly ? ` | Mã CQT quản lý: ${companyInfo.ma_cqt_quan_ly}` : ''}
              </span>
            </div>
          )}
          {config && config.id && (
            <div>
              <strong style={{ color: '#0f172a', marginRight: 10 }}>Tham số Dung sai đang áp dụng:</strong>
              <span style={{ color: '#475569' }}>
                Dung sai đơn giá: <b>{fmtNum(config.dung_sai_don_gia_pct)}%</b> | Ngưỡng lệch lớn: <b>{fmtNum(config.nguong_lech_lon_pct)}%</b> hoặc <b>{Number(config.nguong_lech_lon_tien).toLocaleString('vi-VN')} ₫</b> | Hạn mức duyệt ngoại lệ: <b>{Number(config.han_muc_duyet).toLocaleString('vi-VN')} ₫</b>
              </span>
            </div>
          )}
        </div>
      )}

      {msg && (
        <div className={`alert-banner ${msg.type === 'error' ? 'alert-error' : 'alert-success'}`}>
          {msg.text}
        </div>
      )}

      {/* PHẦN TRÊN: DANH SÁCH HÓA ĐƠN CẦN ĐỐI SOÁT */}
      <div className="panel" style={{ marginBottom: 24 }}>
        <div className="panel-heading">
          <div>
            <h2>
              Danh sách Hóa đơn cần Đối soát ({displayedInvoices.length}
              {displayedInvoices.length !== invoices.length ? ` / ${invoices.length}` : ''})
            </h2>
          </div>
        </div>

        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>ID</th>
                <th>SỐ HÓA ĐƠN</th>
                <th>NHÀ CUNG CẤP</th>
                <th>ĐƠN VỊ MUA HÀNG</th>
                <th>PO THAM CHIẾU</th>
                <th>TIỀN HÓA ĐƠN (₫)</th>
                <th>PHẢI TRẢ THEO KHO / PO (₫)</th>
                <th>TRẠNG THÁI</th>
                <th style={{ textAlign: 'center' }}>THAO TÁC</th>
              </tr>
            </thead>
            <tbody>
              {groupedEntries.length === 0 ? (
                <tr>
                  <td colSpan="9" style={{ textAlign: 'center', padding: '24px' }} className="muted-cell">
                    Không có hóa đơn nào phù hợp với bộ lọc.
                  </td>
                </tr>
              ) : (
                groupedEntries.map((entry) => {
                  const items = entry.items
                  const isMulti = items.length > 1
                  const first = items[0]
                  const ncc = nccMap[first.nha_cung_cap_id]
                  const po = poMap[first.po_id]
                  const pInfo = poPayableMap[Number(first.po_id)]

                  if (!isMulti) {
                    const inv = first
                    const isSelected = selectedDetail?.id === inv.id
                    const invAmt = Number(inv.tong_thanh_toan || 0)
                    return (
                      <tr
                        key={entry.key}
                        onClick={() => viewInvoiceMatching(inv.id)}
                        style={{
                          cursor: 'pointer',
                          background: isSelected ? '#f0f7ff' : undefined,
                        }}
                      >
                        <td>#{inv.id}</td>
                        <td>
                          <strong className="invoice-id">{inv.so_hoa_don}</strong>
                        </td>
                        <td>
                          <strong>{ncc ? ncc.ten : `NCC #${inv.nha_cung_cap_id}`}</strong>
                        </td>
                        <td>
                          {inv.ten_nguoi_mua ? (
                            <div>
                              <strong style={{ display: 'block', lineHeight: 1.35 }}>{inv.ten_nguoi_mua}</strong>
                              {inv.mst_nguoi_mua && (
                                <small style={{ color: '#64748b' }}>MST: {inv.mst_nguoi_mua}</small>
                              )}
                            </div>
                          ) : (
                            <span className="muted-cell">Chưa ghi</span>
                          )}
                        </td>
                        <td>
                          <span>{po ? po.so_po : `PO #${inv.po_id}`}</span>
                        </td>
                        <td className="amount-cell">{invAmt.toLocaleString('vi-VN')}</td>
                        <td className="amount-cell">
                          {pInfo ? (
                            <div>
                              <strong style={{ color: pInfo.mucPhaiTraKho > invAmt ? '#0f766e' : '#0f172a' }}>
                                {pInfo.mucPhaiTraKho.toLocaleString('vi-VN')}
                              </strong>
                              {po?.loai_po === 'HANG_HOA' && pInfo.slPo > 0 && (
                                <small style={{ display: 'block', color: '#64748b', fontWeight: 500 }}>
                                  Nhận đạt: {fmtNum(pInfo.slKho)}/{fmtNum(pInfo.slPo)}
                                </small>
                              )}
                              {pInfo.conThieuHd > 0 && ['PARTIAL', 'MATCHED', 'RECONCILED'].includes(inv.trang_thai) && (
                                <small style={{ display: 'block', color: '#b45309', fontWeight: 600 }}>
                                  Cần TT thêm đợt sau: {pInfo.conThieuHd.toLocaleString('vi-VN')} ₫
                                </small>
                              )}
                            </div>
                          ) : (
                            '—'
                          )}
                        </td>
                        <td>
                          <span
                            className={`status-pill ${
                              inv.trang_thai === 'MATCHED' || inv.trang_thai === 'RECONCILED'
                                ? 'success'
                                : inv.trang_thai === 'MISMATCH'
                                ? 'danger'
                                : 'warning'
                            }`}
                          >
                            {TRANG_THAI_LABEL[inv.trang_thai] || inv.trang_thai} {inv.theo_ngoai_le ? '(Ngoại lệ)' : ''}
                          </span>
                        </td>
                        <td onClick={(e) => e.stopPropagation()} style={{ textAlign: 'center' }}>
                          {canMatch && inv.trang_thai !== 'RECONCILED' && (
                            <button
                              type="button"
                              className="button button-primary"
                              style={{ height: 32, padding: '0 12px', marginRight: 8, fontSize: 12.5 }}
                              onClick={() => runMatching(inv.id)}
                              disabled={matchingId === inv.id || isBatchMatching}
                            >
                              {matchingId === inv.id ? '⏳ Đang đối soát...' : '⇄ Chạy đối soát'}
                            </button>
                          )}
                          {canMatch && (inv.trang_thai === 'MATCHED' || inv.trang_thai === 'PARTIAL') && (
                            <button
                              type="button"
                              className="button button-secondary"
                              style={{ height: 32, padding: '0 12px', fontSize: 12.5 }}
                              onClick={() => confirmReconciled(inv.id)}
                              disabled={confirmingId === inv.id || isBatchMatching}
                            >
                              {confirmingId === inv.id
                                ? '⏳ Đang khóa...'
                                : inv.trang_thai === 'PARTIAL'
                                ? '✓ Hoàn tất đối soát đợt'
                                : '✓ Hoàn tất đối soát'}
                            </button>
                          )}
                        </td>
                      </tr>
                    )
                  }

                  // Dòng gộp nhiều đợt hóa đơn thuộc cùng 1 PO: Dòng chuẩn ở trên, bên dưới lần lượt Đợt 1, Đợt 2...
                  const isAnySelected = items.some((i) => i.id === selectedDetail?.id)
                  const totalGroupAmt = items.reduce((s, i) => s + Number(i.tong_thanh_toan || 0), 0)
                  const totalGroupSl = items.reduce((s, i) => s + Number(i.tong_so_luong || 0), 0)
                  const groupKey = `po-${first.po_id}`
                  const allReconciled = items.every((i) => i.trang_thai === 'RECONCILED')
                  const anyUnmatched = items.some((i) => i.trang_thai === 'CHUA_DOI_SOAT')
                  const anyMismatch = items.some((i) => i.trang_thai === 'MISMATCH')
                  const anyValidBatch = items.some((i) => ['PARTIAL', 'MATCHED', 'RECONCILED'].includes(i.trang_thai))
                  const allMatchedOrRec = items.every((i) => i.trang_thai === 'MATCHED' || i.trang_thai === 'RECONCILED')
                  const hasConfirmable = items.some((i) => i.trang_thai === 'MATCHED' || i.trang_thai === 'PARTIAL')

                  // Nhận diện trường hợp Đợt 1 đã khớp kho nhưng Đợt 2 chưa nhập kho đủ (tổng SL các đợt <= SL PO nhưng kho chưa nhận hết)
                  const isWaitingNextGrn =
                    anyMismatch &&
                    anyValidBatch &&
                    pInfo &&
                    pInfo.slPo > 0 &&
                    totalGroupSl <= pInfo.slPo &&
                    pInfo.slKho < totalGroupSl

                  const summaryStatus = allReconciled
                    ? { label: `Đã đối soát (${items.length} đợt)`, tone: 'success' }
                    : allMatchedOrRec
                    ? { label: `Khớp (${items.length} đợt)`, tone: 'success' }
                    : isWaitingNextGrn
                    ? { label: 'Khớp một phần (Chờ kho đợt sau)', tone: 'warning' }
                    : anyMismatch
                    ? { label: 'Có đợt lệch', tone: 'danger' }
                    : anyUnmatched
                    ? { label: 'Chưa đối soát đủ', tone: 'warning' }
                    : { label: 'Khớp một phần', tone: 'warning' }

                  const standardCode = po ? `HD-${po.so_po}` : `HD-PO#${first.po_id}`

                  return (
                    <tr
                      key={entry.key}
                      onClick={() => {
                        const target = items.some((i) => i.id === selectedDetail?.id)
                          ? selectedDetail.id
                          : items[items.length - 1].id
                        viewInvoiceMatching(target)
                      }}
                      style={{
                        cursor: 'pointer',
                        background: isAnySelected ? '#f0f7ff' : undefined,
                      }}
                    >
                      <td style={{ verticalAlign: 'top' }}>
                        <div style={{ minHeight: 28, display: 'flex', alignItems: 'center', fontWeight: 700, color: '#334155' }}>
                          {items.length} đợt
                        </div>
                        <div style={{ borderTop: '1px dashed #e2e8f0', marginTop: 6, paddingTop: 6, display: 'flex', flexDirection: 'column', gap: 6 }}>
                          {items.map((it) => (
                            <div key={it.id} style={{ fontSize: 12, color: '#64748b', lineHeight: '22px' }}>
                              #{it.id}
                            </div>
                          ))}
                        </div>
                      </td>

                      <td style={{ verticalAlign: 'top' }}>
                        <div style={{ minHeight: 28, display: 'flex', alignItems: 'center', gap: 6 }}>
                          <strong className="invoice-id" style={{ fontSize: 13.5 }}>
                            {standardCode}
                          </strong>
                          <span style={{ fontSize: 11.5, color: '#475569', background: '#e2e8f0', padding: '1px 6px', fontWeight: 600 }}>
                            Gộp {items.length} đợt
                          </span>
                        </div>
                        <div style={{ borderTop: '1px dashed #cbd5e1', marginTop: 6, paddingTop: 6, display: 'flex', flexDirection: 'column', gap: 6 }}>
                          {items.map((it, idx) => {
                            const activeSub = selectedDetail?.id === it.id
                            return (
                              <div
                                key={it.id}
                                onClick={(e) => {
                                  e.stopPropagation()
                                  viewInvoiceMatching(it.id)
                                }}
                                style={{
                                  fontSize: 12.5,
                                  lineHeight: '22px',
                                  paddingLeft: 8,
                                  borderLeft: `3px solid ${activeSub ? '#2563eb' : '#cbd5e1'}`,
                                  color: activeSub ? '#1d4ed8' : '#334155',
                                  fontWeight: activeSub ? 700 : 500,
                                  whiteSpace: 'nowrap',
                                }}
                                title="Bấm để xem chi tiết bước kiểm tra của đợt này"
                              >
                                Đợt {idx + 1}: <span className="invoice-id">{it.so_hoa_don}</span>
                                {Number(it.tong_so_luong || 0) > 0 && (
                                  <span style={{ color: '#64748b', fontWeight: 400, fontSize: 11.5 }}>
                                    {' '}({fmtNum(it.tong_so_luong)} đv)
                                  </span>
                                )}
                              </div>
                            )
                          })}
                        </div>
                      </td>

                      <td style={{ verticalAlign: 'top' }}>
                        <div style={{ minHeight: 28, display: 'flex', alignItems: 'center' }}>
                          <strong>{ncc ? ncc.ten : `NCC #${first.nha_cung_cap_id}`}</strong>
                        </div>
                      </td>

                      <td style={{ verticalAlign: 'top' }}>
                        {first.ten_nguoi_mua ? (
                          <div>
                            <strong style={{ display: 'block', lineHeight: 1.35 }}>{first.ten_nguoi_mua}</strong>
                            {first.mst_nguoi_mua && (
                              <small style={{ color: '#64748b' }}>MST: {first.mst_nguoi_mua}</small>
                            )}
                          </div>
                        ) : (
                          <span className="muted-cell">Chưa ghi</span>
                        )}
                      </td>

                      <td style={{ verticalAlign: 'top' }}>
                        <div style={{ minHeight: 28, display: 'flex', alignItems: 'center', fontWeight: 600 }}>
                          {po ? po.so_po : `PO #${first.po_id}`}
                        </div>
                      </td>

                      <td className="amount-cell" style={{ verticalAlign: 'top' }}>
                        <div style={{ minHeight: 28, display: 'flex', alignItems: 'center', justifyContent: 'flex-end' }}>
                          <strong style={{ fontSize: 14, color: '#0f172a' }}>
                            {totalGroupAmt.toLocaleString('vi-VN')}
                          </strong>
                        </div>
                        <div style={{ borderTop: '1px dashed #e2e8f0', marginTop: 6, paddingTop: 6, display: 'flex', flexDirection: 'column', gap: 6 }}>
                          {items.map((it, idx) => (
                            <div key={it.id} style={{ fontSize: 12, color: '#475569', lineHeight: '22px', whiteSpace: 'nowrap' }}>
                              Đợt {idx + 1}: {Number(it.tong_thanh_toan || 0).toLocaleString('vi-VN')}
                            </div>
                          ))}
                        </div>
                      </td>

                      <td className="amount-cell" style={{ verticalAlign: 'top' }}>
                        {pInfo ? (
                          <div>
                            <div style={{ minHeight: 28, display: 'flex', alignItems: 'center', justifyContent: 'flex-end' }}>
                              <strong style={{ fontSize: 14, color: '#15803d' }}>
                                {pInfo.mucPhaiTraKho.toLocaleString('vi-VN')}
                              </strong>
                            </div>
                            {po?.loai_po === 'HANG_HOA' && pInfo.slPo > 0 && (
                              <small style={{ display: 'block', color: '#64748b', fontWeight: 500, marginTop: 4 }}>
                                Nhận đạt: {fmtNum(pInfo.slKho)}/{fmtNum(pInfo.slPo)}
                              </small>
                            )}
                            {isWaitingNextGrn ? (
                              <small style={{ display: 'block', color: '#b45309', fontWeight: 600 }}>
                                Chưa nhập kho đủ cho đợt sau ({fmtNum(totalGroupSl - pInfo.slKho)} đv)
                              </small>
                            ) : pInfo.conThieuHd > 0 ? (
                              <small style={{ display: 'block', color: '#b45309', fontWeight: 600 }}>
                                Cần TT thêm: {pInfo.conThieuHd.toLocaleString('vi-VN')} ₫
                              </small>
                            ) : (
                              <small style={{ display: 'block', color: '#15803d', fontWeight: 600 }}>
                                Lũy kế {items.length} đợt: {pInfo.tongHdHopLe.toLocaleString('vi-VN')} ₫
                              </small>
                            )}
                          </div>
                        ) : (
                          '—'
                        )}
                      </td>

                      <td style={{ verticalAlign: 'top' }}>
                        <div style={{ minHeight: 28, display: 'flex', alignItems: 'center' }}>
                          <span className={`status-pill ${summaryStatus.tone}`}>
                            {summaryStatus.label}
                          </span>
                        </div>
                        <div style={{ borderTop: '1px dashed #e2e8f0', marginTop: 6, paddingTop: 6, display: 'flex', flexDirection: 'column', gap: 6 }}>
                          {items.map((it, idx) => {
                            const waitingGrnSub = isWaitingNextGrn && it.trang_thai === 'MISMATCH'
                            const subColor =
                              it.trang_thai === 'MATCHED' || it.trang_thai === 'RECONCILED'
                                ? '#15803d'
                                : waitingGrnSub || it.trang_thai === 'PARTIAL'
                                ? '#b45309'
                                : it.trang_thai === 'MISMATCH'
                                ? '#b91c1c'
                                : '#475569'
                            return (
                              <div key={it.id} style={{ fontSize: 11.5, lineHeight: '22px', color: subColor, fontWeight: 600, whiteSpace: 'nowrap' }}>
                                Đợt {idx + 1}: {waitingGrnSub ? 'Chờ nhập kho đợt 2' : (TRANG_THAI_LABEL[it.trang_thai] || it.trang_thai)}
                              </div>
                            )
                          })}
                        </div>
                      </td>

                      <td onClick={(e) => e.stopPropagation()} style={{ textAlign: 'center', verticalAlign: 'top' }}>
                        <div style={{ minHeight: 28, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, flexWrap: 'wrap' }}>
                          {canMatch && !allReconciled && (
                            <button
                              type="button"
                              className="button button-primary"
                              style={{ height: 32, padding: '0 12px', fontSize: 12.5 }}
                              onClick={() => runGroupMatching(items)}
                              disabled={matchingId !== null || isBatchMatching}
                            >
                              {matchingId === groupKey ? '⏳ Đang đối soát...' : '⇄ Chạy đối soát'}
                            </button>
                          )}
                          {canMatch && hasConfirmable && (
                            <button
                              type="button"
                              className="button button-secondary"
                              style={{ height: 32, padding: '0 12px', fontSize: 12.5 }}
                              onClick={() => confirmGroupReconciled(items)}
                              disabled={confirmingId !== null || isBatchMatching}
                            >
                              {confirmingId === groupKey
                                ? '⏳ Đang khóa...'
                                : allMatchedOrRec
                                ? '✓ Hoàn tất đối soát'
                                : '✓ Hoàn tất đối soát đợt'}
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  )
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* PHẦN DƯỚI: CHI TIẾT KẾT QUẢ TỪNG BƯỚC KIỂM TRA */}
      <div className="panel">
        <div className="panel-heading">
          <div>
            <h2>Chi tiết Kết quả từng Bước Kiểm tra</h2>
          </div>
          {selectedDetail && (
            <div>
              <span
                className={`status-pill ${
                  selectedDetail.trang_thai === 'MATCHED' || selectedDetail.trang_thai === 'RECONCILED'
                    ? 'success'
                    : selectedDetail.trang_thai === 'MISMATCH'
                    ? 'danger'
                    : 'warning'
                }`}
                style={{ fontSize: 13, padding: '5px 12px' }}
              >
                {TRANG_THAI_LABEL[selectedDetail.trang_thai] || selectedDetail.trang_thai}
              </span>
            </div>
          )}
        </div>

        {!selectedDetail ? (
          <p className="muted-cell" style={{ padding: '20px 0', textAlign: 'center' }}>
            Hãy bấm vào một Hóa đơn ở bảng phía trên để xem kết quả đối soát.
          </p>
        ) : (
          <div>
            {activeBatchSiblings.length > 1 && (
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  flexWrap: 'wrap',
                  marginBottom: 12,
                  padding: '8px 12px',
                  background: '#eff6ff',
                  border: '1px solid #bfdbfe',
                }}
              >
                <strong style={{ fontSize: 12.5, color: '#1e3a8a', marginRight: 4 }}>
                  Các đợt hóa đơn của {poMap[selectedDetail.po_id]?.so_po || `PO #${selectedDetail.po_id}`}:
                </strong>
                {activeBatchSiblings.map((sib, idx) => {
                  const isCurr = sib.id === selectedDetail.id
                  return (
                    <button
                      key={sib.id}
                      type="button"
                      className={`button ${isCurr ? 'button-primary' : 'button-secondary'}`}
                      style={{ height: 30, padding: '0 12px', fontSize: 12.5 }}
                      onClick={() => viewInvoiceMatching(sib.id)}
                    >
                      Đợt {idx + 1}: {sib.so_hoa_don} ({Number(sib.tong_thanh_toan || 0).toLocaleString('vi-VN')} ₫)
                    </button>
                  )
                })}
              </div>
            )}

            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: 10,
                padding: '12px 16px',
                background: '#f8fafc',
                border: '1px solid #e2e8f0',
                borderRadius: 0,
                marginBottom: 16,
              }}
            >
              <div style={{ lineHeight: 1.6 }}>
                <span className="muted-cell" style={{ marginRight: 6 }}>Hóa đơn đang xem:</span>
                <strong style={{ fontSize: 15, color: '#0f172a' }}>{selectedDetail.so_hoa_don}</strong>
                <span style={{ margin: '0 8px', color: '#cbd5e1' }}>|</span>
                <span className="muted-cell" style={{ marginRight: 6 }}>PO tham chiếu:</span>
                <strong>{poMap[selectedDetail.po_id]?.so_po || `PO #${selectedDetail.po_id}`}</strong>
                <span style={{ margin: '0 8px', color: '#cbd5e1' }}>|</span>
                <span className="muted-cell" style={{ marginRight: 6 }}>Nhà cung cấp:</span>
                <strong>{nccMap[selectedDetail.nha_cung_cap_id]?.ten || `NCC #${selectedDetail.nha_cung_cap_id}`}</strong>
                <span style={{ margin: '0 8px', color: '#cbd5e1' }}>|</span>
                <span className="muted-cell" style={{ marginRight: 6 }}>Bên mua trên HĐ:</span>
                <strong>
                  {selectedDetail.ten_nguoi_mua || 'Chưa ghi'}
                  {selectedDetail.mst_nguoi_mua ? ` (MST: ${selectedDetail.mst_nguoi_mua})` : ''}
                </strong>
              </div>
              <div>
                <span className="muted-cell" style={{ marginRight: 6 }}>Tiền Hóa đơn đang xem:</span>
                <strong style={{ color: '#0f172a', fontSize: 15 }}>
                  {Number(selectedDetail.tong_thanh_toan).toLocaleString('vi-VN')} ₫
                </strong>
              </div>
            </div>

            {selectedDetail.tien_do_thanh_toan_po?.po_id && (() => {
              const td = selectedDetail.tien_do_thanh_toan_po
              const isGoods = td.loai_po === 'HANG_HOA'
              return (
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
                    gap: 12,
                    marginBottom: 16,
                  }}
                >
                  <div style={{ padding: '12px 14px', background: '#f8fafc', border: '1px solid #e2e8f0' }}>
                    <span className="muted-cell" style={{ display: 'block', fontSize: 12, marginBottom: 4 }}>
                      Giá trị Đặt hàng PO (gồm VAT {fmtNum(td.ty_le_vat_pct)}%)
                    </span>
                    <strong style={{ fontSize: 16, color: '#0f172a' }}>
                      {fmtMoney(td.tong_po_gom_vat)}
                    </strong>
                    <small style={{ display: 'block', color: '#64748b', marginTop: 2 }}>
                      Trước VAT: {fmtMoney(td.gia_tri_po_truoc_vat)} • SL đặt: {fmtNum(td.tong_so_luong_po)}
                    </small>
                  </div>

                  <div style={{ padding: '12px 14px', background: '#f0fdf4', border: '1px solid #bbf7d0' }}>
                    <span style={{ display: 'block', fontSize: 12, color: '#166534', fontWeight: 600, marginBottom: 4 }}>
                      Mức tiền cần thanh toán theo Thực nhận Kho (gồm VAT)
                    </span>
                    <strong style={{ fontSize: 17, color: '#15803d' }}>
                      {fmtMoney(td.muc_phai_tra_theo_kho)}
                    </strong>
                    <small style={{ display: 'block', color: '#166534', marginTop: 2 }}>
                      {isGoods
                        ? `Thực nhận đạt: ${fmtNum(td.tong_so_luong_kho_dat)} / ${fmtNum(td.tong_so_luong_po)} đơn vị (${td.so_dot_nhap_kho} đợt kho)`
                        : 'PO Dịch vụ (đối soát 2 chiều)'}
                      {td.tong_so_luong_tu_choi > 0 ? ` • Từ chối hỏng: ${fmtNum(td.tong_so_luong_tu_choi)}` : ''}
                    </small>
                  </div>

                  <div style={{ padding: '12px 14px', background: '#f8fafc', border: '1px solid #e2e8f0' }}>
                    <span className="muted-cell" style={{ display: 'block', fontSize: 12, marginBottom: 4 }}>
                      Lũy kế Hóa đơn hợp lệ trên PO ({td.so_hoa_don_hop_le} HĐ)
                    </span>
                    <strong style={{ fontSize: 16, color: '#0f172a' }}>
                      {fmtMoney(td.tong_hoa_don_hop_le)}
                    </strong>
                    <small style={{ display: 'block', color: '#64748b', marginTop: 2 }}>
                      Đã khóa thanh toán (Reconciled): <strong>{fmtMoney(td.tong_da_chot_reconciled)}</strong>
                    </small>
                  </div>

                  <div
                    style={{
                      padding: '12px 14px',
                      background: td.con_thieu_hoa_don > 0 ? '#fffbeb' : '#f8fafc',
                      border: `1px solid ${td.con_thieu_hoa_don > 0 ? '#fde68a' : '#e2e8f0'}`,
                    }}
                  >
                    <span
                      style={{
                        display: 'block',
                        fontSize: 12,
                        color: td.con_thieu_hoa_don > 0 ? '#b45309' : '#64748b',
                        fontWeight: td.con_thieu_hoa_don > 0 ? 600 : 400,
                        marginBottom: 4,
                      }}
                    >
                      Còn cần thanh toán bổ sung theo hàng đã nhận
                    </span>
                    <strong style={{ fontSize: 16, color: td.con_thieu_hoa_don > 0 ? '#b45309' : '#15803d' }}>
                      {fmtMoney(td.con_thieu_hoa_don)}
                    </strong>
                    <small style={{ display: 'block', color: td.con_thieu_hoa_don > 0 ? '#92400e' : '#64748b', marginTop: 2 }}>
                      {td.con_thieu_hoa_don > 0
                        ? 'Kho đã nhận thêm hàng đợt mới — cần tải thêm Hóa đơn đợt bổ sung'
                        : td.tong_so_luong_kho_dat < td.tong_so_luong_po
                        ? `Đợt này đã khớp đủ hàng thực nhận (chờ giao bù ${fmtNum(td.tong_so_luong_po - td.tong_so_luong_kho_dat)} đơn vị)`
                        : 'Đã cập nhật đủ 100% giá trị thanh toán theo hàng nhận'}
                    </small>
                  </div>
                </div>
              )
            })()}

            {!selectedDetail.lan_doi_soat?.length ? (
              <p className="muted-cell" style={{ padding: '24px 0', textAlign: 'center' }}>
                Hóa đơn này chưa chạy đối soát lần nào. Hãy bấm nút <strong>"⇄ Chạy đối soát"</strong> ở bảng trên để thực hiện đối chiếu tự động.
              </p>
            ) : (
              selectedDetail.lan_doi_soat.map((lan) => {
                const steps = Array.isArray(lan.chi_tiet_buoc)
                  ? lan.chi_tiet_buoc
                  : JSON.parse(lan.chi_tiet_buoc || '[]')
                return (
                  <div key={lan.id} className="detail-box" style={{ marginBottom: 18, background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: 0, padding: 18 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                      <div>
                        <strong style={{ fontSize: 14, color: '#0f172a' }}>
                          Lần chạy đối soát #{lan.id} — Kết quả:{' '}
                          <span style={{ color: lan.ket_qua === 'MATCHED' ? '#15803d' : lan.ket_qua === 'PARTIAL' ? '#b45309' : '#b91c1c' }}>
                            {TRANG_THAI_LABEL[lan.ket_qua] || lan.ket_qua}
                          </span>
                        </strong>
                      </div>
                      <span className="muted-cell">{new Date(lan.thoi_gian).toLocaleString('vi-VN')}</span>
                    </div>

                    {lan.lech_lon && (
                      <div className="alert-error" style={{ marginBottom: 12, padding: '10px 14px', borderRadius: 0, background: '#fff0ee', border: '1px solid #fecaca', color: '#b91c1c' }}>
                        ⚠️ Đánh dấu <strong>LỆCH LỚN</strong> — Tổng tiền lệch: <b>{Number(lan.muc_lech_tien).toLocaleString('vi-VN')} ₫</b>
                      </div>
                    )}

                    <div className="table-wrap">
                      <table style={{ tableLayout: 'fixed', width: '100%' }}>
                        <thead>
                          <tr>
                            <th style={{ width: '23%', whiteSpace: 'normal' }}>BƯỚC KIỂM TRA</th>
                            <th style={{ width: '24%', whiteSpace: 'normal' }}>DỮ LIỆU TRÊN HÓA ĐƠN</th>
                            <th style={{ width: '25%', whiteSpace: 'normal' }}>DỮ LIỆU THAM CHIẾU (PO / GRN / CÔNG TY)</th>
                            <th style={{ width: '9%', textAlign: 'center', whiteSpace: 'nowrap' }}>KẾT QUẢ</th>
                            <th style={{ width: '19%', whiteSpace: 'normal' }}>CHI TIẾT ĐỐI CHIẾU</th>
                          </tr>
                        </thead>
                        <tbody>
                          {steps.map((s) => {
                            const fmt = formatMatchingStep(s, selectedDetail, activePoDetail, activeGrns, nccMap, config)
                            return (
                              <tr key={s.ma_buoc}>
                                <td style={{ whiteSpace: 'normal', verticalAlign: 'top', lineHeight: 1.45 }}>
                                  <strong>{TEN_BUOC[s.ma_buoc] || s.ma_buoc}</strong>
                                </td>
                                <td style={{ whiteSpace: 'normal', wordBreak: 'break-word', verticalAlign: 'top', lineHeight: 1.45 }}>
                                  {fmt.vHd}
                                </td>
                                <td style={{ whiteSpace: 'normal', wordBreak: 'break-word', verticalAlign: 'top', lineHeight: 1.45 }}>
                                  {fmt.vRef}
                                </td>
                                <td style={{ textAlign: 'center', verticalAlign: 'top' }}>
                                  <span className={`status-pill ${s.dat ? 'success' : 'danger'}`}>
                                    {s.dat ? 'Đạt' : 'Không đạt'}
                                  </span>
                                </td>
                                <td style={{ whiteSpace: 'normal', wordBreak: 'break-word', verticalAlign: 'top', lineHeight: 1.45, color: s.dat ? '#15803d' : '#b91c1c', fontWeight: s.dat ? 500 : 600 }}>
                                  {fmt.lyDo}
                                </td>
                              </tr>
                            )
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )
              })
            )}
          </div>
        )}
      </div>
    </section>
  )
}
