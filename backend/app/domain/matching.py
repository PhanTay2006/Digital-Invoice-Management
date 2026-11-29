"""Lõi đối soát 3 chiều (F-07): hàm thuần, không phụ thuộc CSDL nên test được."""
from dataclasses import dataclass
from decimal import Decimal as D
from .company import doi_chieu_cong_ty


@dataclass
class Cau_hinh:
    dung_sai_don_gia_pct: D
    nguong_lech_lon_pct: D
    nguong_lech_lon_tien: D
    han_muc_duyet: D


def _fmt_so(val) -> str:
    """Định dạng số kiểu Việt Nam: bỏ .00 dư thừa, tách hàng nghìn bằng dấu chấm."""
    if val is None or val == "":
        return "0"
    d = D(str(val))
    d_norm = d.normalize()
    sign = "-" if d_norm < 0 else ""
    d_abs = abs(d_norm)
    # Tránh dạng khoa học như 1E+2 của Decimal.normalize()
    s = format(d_abs, "f")
    if "." in s:
        int_part, frac_part = s.split(".", 1)
        frac_part = frac_part.rstrip("0")
    else:
        int_part, frac_part = s, ""
    int_fmt = f"{int(int_part):,}".replace(",", ".")
    return f"{sign}{int_fmt},{frac_part}" if frac_part else f"{sign}{int_fmt}"


def _fmt_tien(val) -> str:
    return f"{_fmt_so(val)} ₫"


def _fmt_pct(val) -> str:
    return f"{_fmt_so(D(str(val)).quantize(D('0.01')))}%"


def _mo_ta_ncc(obj: dict) -> str:
    ten = (obj.get("ten_ncc") or "").strip()
    mst = (obj.get("mst_ncc") or "").strip()
    nid = obj.get("nha_cung_cap_id")
    if ten and mst:
        return f"{ten} (MST: {mst})"
    if ten:
        return ten
    return f"NCC #{nid}"


def doi_soat(
    hd,
    dong_hd,
    po,
    dong_po,
    so_dat_luy_ke,
    cfg,
    cong_ty=None,
    phieu_kho_list=None,
    da_doi_soat_luy_ke=None,
    tien_da_doi_soat_luy_ke=None,
):
    """hd/po: dict; dong_hd: list dict (dong_po_id, so_luong, don_gia, thanh_tien);
    dong_po: {id: {so_luong_dat, don_gia}}; so_dat_luy_ke: {dong_po_id: số đạt}.
    cong_ty: optional dict hồ sơ pháp lý Công ty Bên mua để kiểm tra bước (f).
    phieu_kho_list: optional list dict phiếu nhập kho liên kết PO để đối chiếu tên/MST đơn vị.
    da_doi_soat_luy_ke: optional {dong_po_id: tổng SL từ các hóa đơn khác cùng PO đã RECONCILED}.
    tien_da_doi_soat_luy_ke: optional Decimal tổng thanh toán (gồm VAT) của các đợt hóa đơn hợp lệ trước đó trên cùng PO.
    Trả về dict: ket_qua, lech_lon, muc_lech_tien, chi_tiet_buoc, tong_hop_thanh_toan."""
    buoc, lech_tien, lech_pct, partial = [], D(0), D(0), False

    def them(ma, dat, v_hd, v_ref, ly_do="", ghi_chu_dat=""):
        buoc.append({
            "ma_buoc": ma,
            "dat": dat,
            "gia_tri_hoa_don": str(v_hd),
            "gia_tri_tham_chieu": str(v_ref),
            "ly_do": ghi_chu_dat if dat else ly_do,
        })

    # (a) NCC trên hóa đơn khớp NCC của PO
    a_ok = hd["nha_cung_cap_id"] == po["nha_cung_cap_id"]
    them(
        "a",
        a_ok,
        _mo_ta_ncc(hd),
        _mo_ta_ncc(po),
        "Nhà cung cấp trên Hóa đơn không khớp với PO tham chiếu",
    )

    # (b) mọi dòng hóa đơn ánh xạ được SKU sang dòng PO
    chua_anh_xa = [d for d in dong_hd if d["dong_po_id"] is None]
    co_dong = [d for d in dong_hd if d["dong_po_id"] is not None]
    n_tong = len(dong_hd)
    n_ok = len(co_dong)
    hd_skus = [str(d.get("ma_sku_ncc") or "").strip() for d in dong_hd if d.get("ma_sku_ncc")]
    unmapped_skus = [str(d.get("ma_sku_ncc") or "?").strip() for d in chua_anh_xa]
    po_skus = [str(v.get("ma_sku") or "").strip() for v in dong_po.values() if v.get("ma_sku")]

    if not chua_anh_xa:
        b_hd_str = f"Đã ánh xạ {n_ok}/{n_tong} dòng" + (f" ({', '.join(hd_skus)})" if hd_skus else "")
    else:
        b_hd_str = f"Chưa ánh xạ {len(chua_anh_xa)}/{n_tong} dòng ({', '.join(unmapped_skus)})"
    b_ref_str = f"{len(dong_po)} dòng PO" + (f" ({', '.join(po_skus)})" if po_skus else "")
    them(
        "b",
        not chua_anh_xa,
        b_hd_str,
        b_ref_str,
        f"Có {len(chua_anh_xa)} dòng hàng chưa ánh xạ được mã SKU sang PO ({', '.join(unmapped_skus)})",
    )

    # (c) số lượng: không dung sai; tính cả lũy kế các hóa đơn trước đó đã RECONCILED trên cùng PO
    sl_ok, sl_ly_do_list = True, []
    sl_hd_t, sl_ref_t, sl_po_t, da_tt_t = D(0), D(0), D(0), D(0)
    loai_po = po.get("loai_po", "HANG_HOA")
    da_ds_map = da_doi_soat_luy_ke or {}
    for d in co_dong:
        p = dong_po[d["dong_po_id"]]
        tran = D(str(p["so_luong_dat"]))
        ref = tran if loai_po == "DICH_VU" else D(str(so_dat_luy_ke.get(d["dong_po_id"], D(0))))
        da_tt = D(str(da_ds_map.get(d["dong_po_id"], D(0))))
        sl_d = D(str(d["so_luong"]))
        tong_hd_luy_ke = da_tt + sl_d
        sl_hd_t += sl_d
        sl_ref_t += ref
        sl_po_t += tran
        da_tt_t += da_tt
        nhan_sp = d.get("ma_sku_ncc") or p.get("ma_sku") or f"Dòng #{d['dong_po_id']}"
        if tong_hd_luy_ke > tran:
            sl_ok = False
            if da_tt > 0:
                sl_ly_do_list.append(
                    f"{nhan_sp}: Tổng SL hóa đơn lũy kế ({_fmt_so(sl_d)} + đã đối soát {_fmt_so(da_tt)} = {_fmt_so(tong_hd_luy_ke)}) vượt SL đặt PO ({_fmt_so(tran)})"
                )
            else:
                sl_ly_do_list.append(f"{nhan_sp}: SL hóa đơn ({_fmt_so(sl_d)}) vượt SL đặt PO ({_fmt_so(tran)})")
            lech_tien += (tong_hd_luy_ke - tran) * D(str(p["don_gia"]))
        elif tong_hd_luy_ke > ref:
            sl_ok = False
            if da_tt > 0 and tong_hd_luy_ke <= tran:
                sl_ly_do_list.append(
                    f"{nhan_sp}: Đợt này ({_fmt_so(sl_d)}) + đợt trước ({_fmt_so(da_tt)}) = {_fmt_so(tong_hd_luy_ke)}/{_fmt_so(tran)} đơn vị PO, nhưng kho mới nhận đạt {_fmt_so(ref)} đơn vị (chưa nhập kho đợt tiếp theo)"
                )
            elif da_tt > 0:
                sl_ly_do_list.append(
                    f"{nhan_sp}: Tổng SL hóa đơn lũy kế ({_fmt_so(sl_d)} + đã đối soát {_fmt_so(da_tt)} = {_fmt_so(tong_hd_luy_ke)}) vượt SL nhập kho đạt ({_fmt_so(ref)})"
                )
            else:
                sl_ly_do_list.append(f"{nhan_sp}: SL hóa đơn ({_fmt_so(sl_d)}) vượt SL nhập kho đạt ({_fmt_so(ref)})")
            lech_tien += (tong_hd_luy_ke - ref) * D(str(p["don_gia"]))
        elif ref < tran or tong_hd_luy_ke < tran:
            partial = True  # kho chưa về đủ HOẶC mới chỉ tải hóa đơn của 1 đợt, còn thiếu hóa đơn đợt bổ sung

    # Trường hợp PO có nhiều dòng mặt hàng mà hóa đơn đợt này chưa xuất hết các dòng còn lại trên PO
    if sl_ok and not partial:
        mapped_dp_ids = {d["dong_po_id"] for d in co_dong}
        for dpid, p_line in dong_po.items():
            if dpid not in mapped_dp_ids:
                da_tt_other = D(str(da_ds_map.get(dpid, D(0))))
                if da_tt_other < D(str(p_line["so_luong_dat"])):
                    partial = True
                    break

    c_hd_str = f"{_fmt_so(sl_hd_t)} đơn vị"
    if da_tt_t > 0:
        c_hd_str += f" (Lũy kế gồm đợt trước: {_fmt_so(sl_hd_t + da_tt_t)})"
    if loai_po == "DICH_VU":
        c_ref_str = f"PO Dịch vụ: {_fmt_so(sl_po_t)} đơn vị (bỏ qua GRN)"
    else:
        c_ref_str = f"Nhập kho đạt: {_fmt_so(sl_ref_t)} / Đặt PO: {_fmt_so(sl_po_t)}"
    if da_tt_t > 0:
        c_ref_str += f" | Đã đối soát đợt trước: {_fmt_so(da_tt_t)}"

    c_note_ok = ""
    if sl_ok and partial:
        if sl_ref_t < sl_po_t:
            c_note_ok = f"Khớp một phần — Kho mới nhận đạt {_fmt_so(sl_ref_t)}/{_fmt_so(sl_po_t)} đơn vị (chờ giao bổ sung)"
        else:
            con_thieu_sl_hd = max(D(0), sl_po_t - (sl_hd_t + da_tt_t))
            c_note_ok = (
                f"Khớp một phần ({_fmt_so(sl_hd_t + da_tt_t)}/{_fmt_so(sl_po_t)} đơn vị) — "
                f"Kho đã nhận đủ {_fmt_so(sl_ref_t)} đơn vị, cần tải thêm Hóa đơn đợt bổ sung cho {_fmt_so(con_thieu_sl_hd)} đơn vị còn lại"
            )
    them("c", sl_ok, c_hd_str, c_ref_str, "; ".join(sl_ly_do_list) or "Số lượng vượt mức cho phép", c_note_ok)

    # (d) đơn giá trong dung sai %
    gia_ok = True
    gia_ly_do_list = []
    gia_hd_parts = []
    gia_ref_parts = []
    ds_pct = D(str(cfg.dung_sai_don_gia_pct))
    max_pct_ok = D(0)

    for d in co_dong:
        p = dong_po[d["dong_po_id"]]
        pg = D(str(p["don_gia"]))
        dg_hd = D(str(d["don_gia"]))
        sku_hd = d.get("ma_sku_ncc") or p.get("ma_sku")
        sku_po = p.get("ma_sku") or d.get("ma_sku_ncc")
        gia_hd_parts.append(f"{sku_hd}: {_fmt_tien(dg_hd)}" if sku_hd else _fmt_tien(dg_hd))

        if pg == 0:
            gia_ref_parts.append(f"{sku_po}: 0 ₫" if sku_po else "0 ₫")
            continue

        tran_gia = pg * (D(100) + ds_pct) / D(100)
        gia_ref_parts.append(
            (f"{sku_po}: " if sku_po else "")
            + f"{_fmt_tien(pg)} (±{_fmt_pct(ds_pct)}, tối đa {_fmt_tien(tran_gia)})"
        )
        pct = abs(dg_hd - pg) / pg * D(100)
        if pct > ds_pct:
            gia_ok = False
            gia_ly_do_list.append(
                (f"{sku_hd}: " if sku_hd else "")
                + f"Đơn giá lệch {_fmt_pct(pct)} ({_fmt_tien(dg_hd)} so với {_fmt_tien(pg)}) > dung sai {_fmt_pct(ds_pct)}"
            )
            lech_tien += abs(dg_hd - pg) * D(str(d["so_luong"]))
            lech_pct = max(lech_pct, pct)
        else:
            max_pct_ok = max(max_pct_ok, pct)

    d_hd_str = " | ".join(gia_hd_parts) if gia_hd_parts else "Không có dòng ánh xạ"
    d_ref_str = " | ".join(gia_ref_parts) if gia_ref_parts else f"Dung sai cho phép: ±{_fmt_pct(ds_pct)}"
    d_note_ok = (
        f"Hợp lệ (lệch {_fmt_pct(max_pct_ok)} ≤ dung sai {_fmt_pct(ds_pct)})"
        if (gia_ok and co_dong and max_pct_ok > 0)
        else (f"Hợp lệ (khớp 100%, dung sai ±{_fmt_pct(ds_pct)})" if (gia_ok and co_dong) else "")
    )
    them("d", gia_ok, d_hd_str, d_ref_str, "; ".join(gia_ly_do_list) or "Đơn giá vượt ngưỡng dung sai", d_note_ok)

    # (e) tổng tiền, VAT, cọc & cập nhật mức tiền cần thanh toán theo tiến độ nhập kho từng đợt
    tong = sum((D(str(d["thanh_tien"])) for d in dong_hd), D(0))
    truoc_vat = D(str(hd["tong_truoc_vat"]))
    vat_hd = D(str(hd["vat"]))
    coc_tru = D(str(hd["tien_coc_tru"]))
    tong_tt_hd = D(str(hd["tong_thanh_toan"]))
    coc_po = D(str(po["tien_coc"]))
    tong_tt_mong_doi = tong + vat_hd - coc_tru
    tien_dot_truoc = D(str(tien_da_doi_soat_luy_ke or 0))

    # Tính mức tiền cần thanh toán theo hàng thực nhận đạt tại kho (bao gồm VAT hiệu dụng trên HĐ)
    ty_le_vat = (vat_hd / truoc_vat) if truoc_vat > 0 else D("0.10")
    don_gia_map_hd = {
        d["dong_po_id"]: D(str(d["don_gia"]))
        for d in co_dong
        if d.get("dong_po_id") is not None
    }
    gia_tri_kho_truoc_vat = D(0)
    gia_tri_po_truoc_vat = D(0)
    for dpid, p_line in dong_po.items():
        sl_po_line = D(str(p_line["so_luong_dat"]))
        sl_kho_line = sl_po_line if loai_po == "DICH_VU" else D(str(so_dat_luy_ke.get(dpid, D(0))))
        dg_ap_dung = don_gia_map_hd.get(dpid, D(str(p_line["don_gia"]))) if gia_ok else D(str(p_line["don_gia"]))
        gia_tri_po_truoc_vat += sl_po_line * dg_ap_dung
        gia_tri_kho_truoc_vat += sl_kho_line * dg_ap_dung

    vat_kho_uoc_tinh = (gia_tri_kho_truoc_vat * ty_le_vat).quantize(D("1"))
    vat_po_uoc_tinh = (gia_tri_po_truoc_vat * ty_le_vat).quantize(D("1"))
    coc_ap_dung_kho = min(coc_po, gia_tri_kho_truoc_vat + vat_kho_uoc_tinh) if coc_tru > 0 else D(0)
    muc_phai_tra_theo_kho = max(D(0), gia_tri_kho_truoc_vat + vat_kho_uoc_tinh - coc_ap_dung_kho)
    tong_gia_tri_po_gom_vat = max(D(0), gia_tri_po_truoc_vat + vat_po_uoc_tinh - (coc_po if coc_tru > 0 else D(0)))
    tong_tt_luy_ke_po = tien_dot_truoc + tong_tt_hd
    con_can_thanh_toan_them = max(D(0), muc_phai_tra_theo_kho - tong_tt_luy_ke_po)

    e_reasons = []
    if tong != truoc_vat:
        e_reasons.append(f"Tổng thành tiền các dòng ({_fmt_tien(tong)}) khác Tổng trước VAT ({_fmt_tien(truoc_vat)})")
    if tong_tt_hd != truoc_vat + vat_hd - coc_tru:
        e_reasons.append(
            f"Tổng thanh toán ({_fmt_tien(tong_tt_hd)}) khác Trước VAT + VAT - Cọc ({_fmt_tien(truoc_vat + vat_hd - coc_tru)})"
        )
    if coc_tru > coc_po:
        e_reasons.append(f"Tiền cọc khấu trừ ({_fmt_tien(coc_tru)}) vượt tiền cọc trên PO ({_fmt_tien(coc_po)})")
    e_ok = len(e_reasons) == 0

    e_hd_str = f"{_fmt_tien(tong_tt_hd)} (Trước VAT: {_fmt_tien(truoc_vat)} + VAT: {_fmt_tien(vat_hd)}"
    e_hd_str += f" - Cọc: {_fmt_tien(coc_tru)})" if coc_tru > 0 else ")"
    if tien_dot_truoc > 0:
        e_hd_str += f" | Lũy kế thanh toán PO: {_fmt_tien(tong_tt_luy_ke_po)} (Đợt trước: {_fmt_tien(tien_dot_truoc)})"

    e_ref_str = f"HĐ đợt này: {_fmt_tien(tong_tt_mong_doi)}"
    if loai_po == "HANG_HOA":
        e_ref_str += f" | Phải trả theo kho đạt ({_fmt_so(sl_ref_t)}/{_fmt_so(sl_po_t)}): {_fmt_tien(muc_phai_tra_theo_kho)}"
        if partial and tong_gia_tri_po_gom_vat > muc_phai_tra_theo_kho:
            e_ref_str += f" / Toàn PO (gồm VAT): {_fmt_tien(tong_gia_tri_po_gom_vat)}"
    elif coc_tru > 0 or coc_po > 0:
        e_ref_str += f" (Cọc trừ: {_fmt_tien(coc_tru)} / Cọc PO: {_fmt_tien(coc_po)})"

    e_note_ok = ""
    if e_ok and sl_ok:
        if partial:
            if sl_ref_t < sl_po_t:
                e_note_ok = (
                    f"Đủ điều kiện thanh toán đợt này: {_fmt_tien(tong_tt_hd)} "
                    f"(cho {_fmt_so(sl_hd_t)}/{_fmt_so(sl_po_t)} đơn vị đạt; chờ giao bù {_fmt_so(sl_po_t - sl_ref_t)} đơn vị)"
                )
            else:
                e_note_ok = (
                    f"HĐ đợt này hợp lệ ({_fmt_tien(tong_tt_hd)}) — Kho đã nhận đủ {_fmt_so(sl_ref_t)} đơn vị, "
                    f"mức phải trả theo kho là {_fmt_tien(muc_phai_tra_theo_kho)}; cần tải thêm Hóa đơn đợt bổ sung ({_fmt_tien(con_can_thanh_toan_them)})"
                )
        elif tien_dot_truoc > 0:
            e_note_ok = (
                f"Hợp lệ — Tổng tiền thanh toán lũy kế đạt đủ {_fmt_tien(tong_tt_luy_ke_po)} "
                f"(Đợt trước: {_fmt_tien(tien_dot_truoc)} + Đợt này: {_fmt_tien(tong_tt_hd)})"
            )

    them("e", e_ok, e_hd_str, e_ref_str, "; ".join(e_reasons) or "Tổng tiền/VAT/cọc không khớp", e_note_ok)

    # (f) thông tin công ty mình trên hóa đơn (và phiếu nhập kho nếu có) khớp Hồ sơ Thông tin công ty
    if cong_ty is not None:
        kt_cty = doi_chieu_cong_ty(
            hd.get("ten_nguoi_mua"),
            hd.get("mst_nguoi_mua"),
            cong_ty,
            bat_buoc_ten=True,
        )
        grn_errors: list[str] = []
        grn_summaries: list[str] = []
        if loai_po == "HANG_HOA":
            for pk in phieu_kho_list or []:
                ten_pk = pk.get("ten_don_vi")
                mst_pk = pk.get("mst_don_vi")
                so_p = pk.get("so_phieu") or f"#{pk.get('id', '?')}"
                if ten_pk or mst_pk:
                    kt_pk = doi_chieu_cong_ty(ten_pk, mst_pk, cong_ty, bat_buoc_ten=False)
                    grn_summaries.append(
                        f"{so_p}: {ten_pk or '—'}" + (f" (MST: {mst_pk})" if mst_pk else "")
                    )
                    if not kt_pk["dat"]:
                        grn_errors.append(f"Phiếu kho {so_p}: {kt_pk['thong_bao']}")

        hd_buyer_str = " | ".join(
            x for x in (
                kt_cty.get("ten_tren_phieu"),
                f"MST: {kt_cty['mst_tren_phieu']}" if kt_cty.get("mst_tren_phieu") else None,
            ) if x
        ) or "Chưa ghi trên hóa đơn"

        hd_display = f"HĐ: {hd_buyer_str}"
        if grn_summaries:
            hd_display = f"{hd_display} || Kho: {'; '.join(grn_summaries)}"

        reasons: list[str] = []
        if not kt_cty["dat"]:
            reasons.append(kt_cty["thong_bao"])
        reasons.extend(grn_errors)

        f_ok = bool(kt_cty["dat"] and not grn_errors)
        gia_tri_tc = f"{kt_cty['ten_cong_ty']} | MST: {kt_cty['mst_cong_ty']}"
        them("f", f_ok, hd_display, gia_tri_tc, "; ".join(reasons))

    dat_het = all(b["dat"] for b in buoc)
    ket_qua = "PARTIAL" if dat_het and partial else "MATCHED" if dat_het else "MISMATCH"
    lech_lon = ket_qua == "MISMATCH" and (lech_pct >= cfg.nguong_lech_lon_pct or lech_tien >= cfg.nguong_lech_lon_tien)
    def _clean_dec(v: D) -> str:
        s = format(D(str(v)).normalize(), "f")
        if "." in s:
            s = s.rstrip("0").rstrip(".")
        return s or "0"

    tong_hop_tt = {
        "tien_hoa_don_nay": _clean_dec(tong_tt_hd),
        "tien_da_doi_soat_dot_truoc": _clean_dec(tien_dot_truoc),
        "tong_thanh_toan_luy_ke_po": _clean_dec(tong_tt_luy_ke_po),
        "muc_phai_tra_theo_kho": _clean_dec(muc_phai_tra_theo_kho),
        "con_can_thanh_toan_them": _clean_dec(con_can_thanh_toan_them),
        "tong_gia_tri_po_gom_vat": _clean_dec(tong_gia_tri_po_gom_vat),
        "so_luong_kho_dat": _clean_dec(sl_ref_t),
        "so_luong_po_dat": _clean_dec(sl_po_t),
    }
    return {
        "ket_qua": ket_qua,
        "lech_lon": lech_lon,
        "muc_lech_tien": lech_tien if lech_tien else None,
        "chi_tiet_buoc": buoc,
        "tong_hop_thanh_toan": tong_hop_tt,
    }
