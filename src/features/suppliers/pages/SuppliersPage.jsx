import { useEffect, useMemo, useState } from 'react'
import { apiFetch } from '../../../services/api'
import { useAuth } from '../../../contexts/AuthContext'
import { validateSupplierForm, validateSkuMappingForm } from '../../../utils/validation'

export default function SuppliersPage() {
  const { user } = useAuth()
  const [suppliers, setSuppliers] = useState([])
  const [skuMappings, setSkuMappings] = useState([])
  const [msg, setMsg] = useState(null)

  const [supplierSearch, setSupplierSearch] = useState('')
  const [supplierSort, setSupplierSort] = useState('name_asc')
  const [skuSearch, setSkuSearch] = useState('')
  const [skuSort, setSkuSort] = useState('id_desc')

  const [ten, setTen] = useState('')
  const [mst, setMst] = useState('')
  const [diaChi, setDiaChi] = useState('')

  const [nccId, setNccId] = useState('')
  const [maSkuNcc, setMaSkuNcc] = useState('')
  const [maSkuNoiBo, setMaSkuNoiBo] = useState('')
  const [tenSanPham, setTenSanPham] = useState('')
  const [supplierErrors, setSupplierErrors] = useState({})
  const [skuErrors, setSkuErrors] = useState({})

  const canCreateNcc = ['MUA_HANG', 'QUAN_TRI', 'TOAN_QUYEN'].includes(user?.vai_tro)
  const canMapSku = ['MUA_HANG', 'KE_TOAN_AP', 'TOAN_QUYEN'].includes(user?.vai_tro)

  async function loadData() {
    try {
      const [nccList, axList] = await Promise.all([
        apiFetch('/nha-cung-cap'),
        apiFetch('/anh-xa-sku'),
      ])
      setSuppliers(nccList)
      setSkuMappings(axList)
      if (nccList.length > 0 && !nccId) {
        setNccId(String(nccList[0].id))
      }
    } catch (e) {
      setMsg({ type: 'error', text: e.message })
    }
  }

  useEffect(() => {
    loadData()
  }, [])

  async function handleAddSupplier(e) {
    e.preventDefault()
    setMsg(null)
    const check = validateSupplierForm({ ten, mst })
    if (!check.valid) {
      setSupplierErrors(check.errors)
      setMsg({ type: 'error', text: check.summary })
      return
    }
    setSupplierErrors({})
    try {
      const res = await apiFetch('/nha-cung-cap', {
        method: 'POST',
        body: JSON.stringify({ ten: ten.trim(), mst: mst.trim(), dia_chi: diaChi.trim() || null }),
      })
      setMsg({ type: 'success', text: `Đã lưu Nhà cung cấp mới (ID #${res.id}) vào bảng nha_cung_cap!` })
      setTen('')
      setMst('')
      setDiaChi('')
      setSupplierErrors({})
      await loadData()
    } catch (err) {
      setMsg({ type: 'error', text: err.message })
    }
  }

  async function handleAddMapping(e) {
    e.preventDefault()
    setMsg(null)
    const check = validateSkuMappingForm({ nccId, maSkuNcc, maSkuNoiBo })
    if (!check.valid) {
      setSkuErrors(check.errors)
      setMsg({ type: 'error', text: check.summary })
      return
    }
    setSkuErrors({})
    try {
      const res = await apiFetch('/anh-xa-sku', {
        method: 'POST',
        body: JSON.stringify({
          nha_cung_cap_id: Number(nccId),
          ma_sku_ncc: maSkuNcc.trim(),
          ma_sku_noi_bo: maSkuNoiBo.trim(),
          ten_san_pham: tenSanPham.trim() || null,
        }),
      })
      setMsg({ type: 'success', text: `Đã lưu Ánh xạ SKU (ID #${res.id}) vào bảng anh_xa_sku!` })
      setMaSkuNcc('')
      setMaSkuNoiBo('')
      setTenSanPham('')
      setSkuErrors({})
      await loadData()
    } catch (err) {
      setMsg({ type: 'error', text: err.message })
    }
  }

  const displayedSuppliers = useMemo(() => {
    const q = supplierSearch.trim().toLowerCase()
    const base = q
      ? suppliers.filter((s) =>
          [s.ten, s.mst, s.dia_chi]
            .filter(Boolean)
            .join(' ')
            .toLowerCase()
            .includes(q)
        )
      : [...suppliers]

    base.sort((a, b) => {
      if (supplierSort === 'name_desc') {
        return String(b.ten || '').localeCompare(String(a.ten || ''), 'vi')
      }
      if (supplierSort === 'id_desc') {
        return Number(b.id) - Number(a.id)
      }
      if (supplierSort === 'id_asc') {
        return Number(a.id) - Number(b.id)
      }
      if (supplierSort === 'mst_asc') {
        return String(a.mst || '').localeCompare(String(b.mst || ''), 'vi', { numeric: true })
      }
      // default: name_asc
      return String(a.ten || '').localeCompare(String(b.ten || ''), 'vi')
    })

    return base
  }, [suppliers, supplierSearch, supplierSort])

  const displayedSkuMappings = useMemo(() => {
    const q = skuSearch.trim().toLowerCase()
    const base = q
      ? skuMappings.filter((ax) =>
          [ax.ten_ncc, ax.ma_sku_ncc, ax.ma_sku_noi_bo, ax.ten_san_pham, ax.mo_ta]
            .filter(Boolean)
            .join(' ')
            .toLowerCase()
            .includes(q)
        )
      : [...skuMappings]

    base.sort((a, b) => {
      if (skuSort === 'product_asc') {
        const pA = a.ten_san_pham || a.mo_ta || `Sản phẩm ${a.ma_sku_noi_bo}`
        const pB = b.ten_san_pham || b.mo_ta || `Sản phẩm ${b.ma_sku_noi_bo}`
        return String(pA).localeCompare(String(pB), 'vi')
      }
      if (skuSort === 'supplier_asc') {
        return String(a.ten_ncc || '').localeCompare(String(b.ten_ncc || ''), 'vi') || Number(b.id) - Number(a.id)
      }
      if (skuSort === 'sku_ncc_asc') {
        return String(a.ma_sku_ncc || '').localeCompare(String(b.ma_sku_ncc || ''), 'vi', { numeric: true })
      }
      if (skuSort === 'sku_po_asc') {
        return String(a.ma_sku_noi_bo || '').localeCompare(String(b.ma_sku_noi_bo || ''), 'vi', { numeric: true })
      }
      // default: id_desc
      return Number(b.id) - Number(a.id)
    })

    return base
  }, [skuMappings, skuSearch, skuSort])

  return (
    <section className="module-page">
      <div className="page-heading">
        <div>
          <h1>Quản lý Nhà cung cấp & Ánh xạ SKU</h1>
        </div>
        <div className="heading-actions">
          <button className="button button-secondary" type="button" onClick={loadData}>↻ Làm mới</button>
        </div>
      </div>

      {msg && (
        <div className={`alert-banner ${msg.type === 'error' ? 'alert-error' : 'alert-success'}`}>
          {msg.text}
        </div>
      )}

      <div className="dashboard-columns">
        <div className="panel">
          <div className="panel-heading" style={{ flexWrap: 'wrap', gap: 8 }}>
            <div>
              <h2>
                Danh mục Nhà cung cấp ({displayedSuppliers.length}
                {displayedSuppliers.length !== suppliers.length ? ` / ${suppliers.length}` : ''})
              </h2>
            </div>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
              <input
                type="text"
                value={supplierSearch}
                onChange={(e) => setSupplierSearch(e.target.value)}
                placeholder="Tìm tên NCC, MST..."
                style={{
                  height: 36,
                  padding: '0 10px',
                  borderRadius: 0,
                  border: '1px solid #cbd5e1',
                  fontSize: 13,
                  minWidth: 165,
                }}
              />
              <select
                className="period-select"
                value={supplierSort}
                onChange={(e) => setSupplierSort(e.target.value)}
              >
                <option value="name_asc">Sắp xếp: Tên NCC A → Z</option>
                <option value="name_desc">Sắp xếp: Tên NCC Z → A</option>
                <option value="id_desc">Sắp xếp: Mới thêm nhất</option>
                <option value="id_asc">Sắp xếp: Cũ nhất</option>
                <option value="mst_asc">Mã số thuế: Tăng dần</option>
              </select>
            </div>
          </div>
          <div className="table-wrap" style={{ marginBottom: 22 }}>
            <table>
              <thead>
                <tr>
                  <th>ID</th>
                  <th>TÊN NHÀ CUNG CẤP</th>
                  <th>MÃ SỐ THUẾ (MST)</th>
                  <th>ĐỊA CHỈ</th>
                </tr>
              </thead>
              <tbody>
                {displayedSuppliers.length === 0 ? (
                  <tr>
                    <td colSpan="4" style={{ textAlign: 'center', padding: 20 }} className="muted-cell">
                      Không tìm thấy nhà cung cấp phù hợp.
                    </td>
                  </tr>
                ) : (
                  displayedSuppliers.map((s) => (
                    <tr key={s.id}>
                      <td>#{s.id}</td>
                      <td><strong>{s.ten}</strong></td>
                      <td><code>{s.mst}</code></td>
                      <td>{s.dia_chi || '—'}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          <div className="panel-heading" style={{ flexWrap: 'wrap', gap: 8 }}>
            <div>
              <h2>
                Bảng Ánh xạ Mã hàng SKU ({displayedSkuMappings.length}
                {displayedSkuMappings.length !== skuMappings.length ? ` / ${skuMappings.length}` : ''})
              </h2>
            </div>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
              <input
                type="text"
                value={skuSearch}
                onChange={(e) => setSkuSearch(e.target.value)}
                placeholder="Tìm mã SKU, sản phẩm..."
                style={{
                  height: 36,
                  padding: '0 10px',
                  borderRadius: 0,
                  border: '1px solid #cbd5e1',
                  fontSize: 13,
                  minWidth: 165,
                }}
              />
              <select
                className="period-select"
                value={skuSort}
                onChange={(e) => setSkuSort(e.target.value)}
              >
                <option value="id_desc">Sắp xếp: Mới thêm nhất</option>
                <option value="product_asc">Tên sản phẩm: A → Z</option>
                <option value="supplier_asc">Nhà cung cấp: A → Z</option>
                <option value="sku_ncc_asc">Mã SKU NCC: A → Z</option>
                <option value="sku_po_asc">Mã SKU nội bộ: A → Z</option>
              </select>
            </div>
          </div>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>ID</th>
                  <th>NHÀ CUNG CẤP</th>
                  <th>MÃ SKU TRÊN HÓA ĐƠN NCC</th>
                  <th>MÃ SKU NỘI BỘ (TRÊN PO)</th>
                  <th>TÊN SẢN PHẨM ĐẠI DIỆN</th>
                </tr>
              </thead>
              <tbody>
                {displayedSkuMappings.length === 0 ? (
                  <tr>
                    <td colSpan="5" style={{ textAlign: 'center', padding: 20 }} className="muted-cell">
                      Không tìm thấy ánh xạ SKU phù hợp.
                    </td>
                  </tr>
                ) : (
                  displayedSkuMappings.map((ax) => (
                    <tr key={ax.id}>
                      <td>#{ax.id}</td>
                      <td>{ax.ten_ncc}</td>
                      <td><strong className="invoice-id">{ax.ma_sku_ncc}</strong></td>
                      <td><span className="status-pill success">{ax.ma_sku_noi_bo}</span></td>
                      <td><strong>{ax.ten_san_pham || ax.mo_ta || `Sản phẩm ${ax.ma_sku_noi_bo}`}</strong></td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        <div className="panel">
          <div className="panel-heading">
            <div>
              <h2>Thêm Nhà cung cấp mới</h2>
            </div>
          </div>
          {canCreateNcc ? (
            <form onSubmit={handleAddSupplier} className="crud-form" style={{ marginBottom: 28 }} noValidate>
              <div className="form-group">
                <label>Tên pháp lý doanh nghiệp *</label>
                <input
                  className={supplierErrors.ten ? 'input-error' : ''}
                  value={ten}
                  onChange={(e) => {
                    setTen(e.target.value)
                    setSupplierErrors((prev) => ({ ...prev, ten: undefined }))
                  }}
                  placeholder="VD: Công ty TNHH Thiết Bị Sao Việt"
                />
                {supplierErrors.ten && <span className="field-error">{supplierErrors.ten}</span>}
              </div>
              <div className="form-group">
                <label>Mã số thuế (MST) *</label>
                <input
                  className={supplierErrors.mst ? 'input-error' : ''}
                  value={mst}
                  onChange={(e) => {
                    setMst(e.target.value)
                    setSupplierErrors((prev) => ({ ...prev, mst: undefined }))
                  }}
                  placeholder="VD: 0319876543"
                  maxLength={14}
                />
                {supplierErrors.mst && <span className="field-error">{supplierErrors.mst}</span>}
              </div>
              <div className="form-group">
                <label>Địa chỉ</label>
                <input value={diaChi} onChange={(e) => setDiaChi(e.target.value)} placeholder="Địa chỉ đăng ký kinh doanh" />
              </div>
              <button type="submit" className="button button-primary">Lưu Nhà cung cấp</button>
            </form>
          ) : (
            <div className="role-notice" style={{ marginBottom: 24 }}>
              Vai trò hiện tại ({user?.ten_vai_tro}) chỉ có quyền xem Nhà cung cấp.
            </div>
          )}

          <div className="panel-heading">
            <div>
              <h2>Thêm Ánh xạ SKU (NCC ↔ Nội bộ)</h2>
            </div>
          </div>
          {canMapSku ? (
            <form onSubmit={handleAddMapping} className="crud-form" noValidate>
              <div className="form-group">
                <label>Chọn Nhà cung cấp *</label>
                <select
                  className={skuErrors.nccId ? 'input-error' : ''}
                  value={nccId}
                  onChange={(e) => {
                    setNccId(e.target.value)
                    setSkuErrors((prev) => ({ ...prev, nccId: undefined }))
                  }}
                >
                  {suppliers.map((s) => (
                    <option key={s.id} value={s.id}>{s.ten} ({s.mst})</option>
                  ))}
                </select>
                {skuErrors.nccId && <span className="field-error">{skuErrors.nccId}</span>}
              </div>
              <div className="form-row-2">
                <div className="form-group">
                  <label>Mã SKU bên NCC *</label>
                  <input
                    className={skuErrors.maSkuNcc ? 'input-error' : ''}
                    value={maSkuNcc}
                    onChange={(e) => {
                      setMaSkuNcc(e.target.value)
                      setSkuErrors((prev) => ({ ...prev, maSkuNcc: undefined }))
                    }}
                    placeholder="VD: ABC-02"
                  />
                  {skuErrors.maSkuNcc && <span className="field-error">{skuErrors.maSkuNcc}</span>}
                </div>
                <div className="form-group">
                  <label>Mã SKU nội bộ (PO) *</label>
                  <input
                    className={skuErrors.maSkuNoiBo ? 'input-error' : ''}
                    value={maSkuNoiBo}
                    onChange={(e) => {
                      setMaSkuNoiBo(e.target.value)
                      setSkuErrors((prev) => ({ ...prev, maSkuNoiBo: undefined }))
                    }}
                    placeholder="VD: SKU-02"
                  />
                  {skuErrors.maSkuNoiBo && <span className="field-error">{skuErrors.maSkuNoiBo}</span>}
                </div>
              </div>
              <div className="form-group">
                <label>Tên sản phẩm / hàng hóa</label>
                <input value={tenSanPham} onChange={(e) => setTenSanPham(e.target.value)} placeholder="VD: Thiết bị 5G tiêu chuẩn" />
              </div>
              <button type="submit" className="button button-primary">Lưu Ánh xạ SKU</button>
            </form>
          ) : (
            <div className="role-notice">
              Vai trò hiện tại ({user?.ten_vai_tro}) chỉ có quyền xem bảng Ánh xạ SKU.
            </div>
          )}
        </div>
      </div>
    </section>
  )
}
