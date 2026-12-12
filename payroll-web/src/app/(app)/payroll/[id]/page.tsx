"use client";
import { API_URL } from "@/lib/config";
import { useEffect, useState, useRef } from "react";
import axios from "axios";
import Cookies from "js-cookie";
import { useParams, useRouter } from "next/navigation";
import * as XLSX from 'xlsx';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow, TableFooter } from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ArrowLeft, Download, Save, Upload, Search, FileX2, Eye, Clock, CheckCircle, AlertCircle, Edit, Send, Check, Trash2, History, Users, UserPlus, UserMinus, Calendar } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from "@/components/ui/dialog";
import { jwtDecode } from "jwt-decode";
import { showConfirm, showSuccess, showError } from "@/lib/swal";

export default function PayrollDetailPage() {
  const router = useRouter();
  const routeParams = useParams();
  const id = typeof routeParams?.id === "string" ? routeParams.id : Array.isArray(routeParams?.id) ? routeParams.id[0] : "";

  // Data
  const [record, setRecord] = useState<any>(null);
  const [transactions, setTransactions] = useState<any[]>([]);
  const [allPayItems, setAllPayItems] = useState<any[]>([]);
  const [employeeTypes, setEmployeeTypes] = useState<any[]>([]);
  const [employeeList, setEmployeeList] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  // Headcount Summary State
  const [headcountSummary, setHeadcountSummary] = useState<any>(null);
  const [headcountModalOpen, setHeadcountModalOpen] = useState(false);
  const [headcountModalTab, setHeadcountModalTab] = useState<'new_hires' | 'resigned'>('new_hires');

  // Spreadsheet state
  const [gridData, setGridData] = useState<Record<string, Record<string, string>>>({});
  const [modifiedRows, setModifiedRows] = useState<Set<string>>(new Set());
  const [savingGlobal, setSavingGlobal] = useState(false);
  const [isExportingExcel, setIsExportingExcel] = useState(false);
  const [isExportingPdf, setIsExportingPdf] = useState(false);
  const [user, setUser] = useState<any>(null);
  const [requestingApproval, setRequestingApproval] = useState(false);
  const [approving, setApproving] = useState(false);
  const [deletingRecord, setDeletingRecord] = useState(false);

  // Edit Request State
  const [requestEditOpen, setRequestEditOpen] = useState(false);
  const [requestEditReason, setRequestEditReason] = useState("");
  const [submittingEditRequest, setSubmittingEditRequest] = useState(false);
  const [grantingEdit, setGrantingEdit] = useState(false);
  const [rejectingEdit, setRejectingEdit] = useState(false);

  // History / Audit Log State
  const [historyOpen, setHistoryOpen] = useState(false);
  const [auditLogs, setAuditLogs] = useState<any[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(false);

  // Filters & Sorting
  const [searchTerm, setSearchTerm] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [filterType, setFilterType] = useState("ALL");
  const [sortConfig, setSortConfig] = useState<{ key: string, direction: 'asc'|'desc' }>({ key: 'code', direction: 'asc' });

  // Debounce search
  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(searchTerm), 400);
    return () => clearTimeout(timer);
  }, [searchTerm]);

  // Import Preview State
  const [importPreviewOpen, setImportPreviewOpen] = useState(false);
  const [importSummary, setImportSummary] = useState({ modifiedCount: 0, newCount: 0, errors: [] as string[] });
  const [pendingGridData, setPendingGridData] = useState<Record<string, Record<string, string>> | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [viewingEmp, setViewingEmp] = useState<any>(null);

  const getDisplayName = (val: any): string => {
    if (!val) return '-';
    if (typeof val === 'string') {
      if (val === '[object Object]' || val.trim() === '') return '-';
      return val;
    }
    if (typeof val === 'number') return String(val);
    if (typeof val === 'object') {
      if (val.name) return getDisplayName(val.name);
      if (val.title) return getDisplayName(val.title);
      if (val.label) return getDisplayName(val.label);
      if (val.code) return getDisplayName(val.code);
      return '-';
    }
    return '-';
  };

  const getEmpCode = (val: any): string => {
    if (!val) return '-';
    if (typeof val === 'string') {
      if (val === '[object Object]' || val.trim() === '') return '-';
      return val;
    }
    if (typeof val === 'object') {
      if (val.employeeCode) return getEmpCode(val.employeeCode);
      if (val.code) return getEmpCode(val.code);
      if (val.name) return getDisplayName(val.name);
      return '-';
    }
    return String(val);
  };

  const fetchData = async () => {
    if (!id) return;
    setLoading(true);
    try {
      const token = Cookies.get("token");
      const [recRes, txRes, itemsRes, typeRes, hcRes] = await Promise.all([
        axios.get(`${API_URL}/payroll/records/${id}`, { headers: { Authorization: `Bearer ${token}` } }),
        axios.get(`${API_URL}/payroll/records/${id}/transactions`, { headers: { Authorization: `Bearer ${token}` } }),
        axios.get(`${API_URL}/pay-items`, { headers: { Authorization: `Bearer ${token}` } }),
        axios.get(`${API_URL}/employees/types`, { headers: { Authorization: `Bearer ${token}` } }),
        axios.get(`${API_URL}/payroll/records/${id}/headcount-summary`, { headers: { Authorization: `Bearer ${token}` } }).catch(() => ({ data: null }))
      ]);
      setRecord(recRes.data);
      setTransactions(txRes.data);
      setAllPayItems(itemsRes.data);
      setEmployeeTypes(typeRes.data);
      if (hcRes?.data) {
        setHeadcountSummary(hcRes.data);
      }

      const initialGrid: Record<string, Record<string, string>> = {};
      const empMap = new Map<string, any>();

      txRes.data.forEach((tx: any) => {
         if (!initialGrid[tx.employeeId]) initialGrid[tx.employeeId] = {};
         initialGrid[tx.employeeId][tx.payItemId] = tx.amount ? tx.amount.toString() : '';

         if (!empMap.has(tx.employeeId)) {
            empMap.set(tx.employeeId, { employeeId: tx.employeeId, ...tx.employee });
         }
      });
      setGridData(initialGrid);
      setEmployeeList(Array.from(empMap.values()));
      setModifiedRows(new Set());
    } catch (e) {
      console.error(e);
      toast.error("ดึงข้อมูลไม่สำเร็จ");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const token = Cookies.get("token");
    if (token) {
      try {
        const decoded: any = jwtDecode(token);
        setUser(decoded);
      } catch (e) {
        console.error(e);
      }
    }
  }, []);

  useEffect(() => {
    if (id) {
      fetchData();
    }
  }, [id]);

  const isExecutiveOrAdmin = user?.roles?.some((r: string) => ['Executive', 'System Administrator'].includes(r));
  const isFinanceOrAdmin = user?.roles?.some((r: string) => ['Finance Officer', 'System Administrator'].includes(r));

  const handleRequestApproval = async () => {
    if (modifiedRows.size > 0) {
      showError("กรุณาบันทึกข้อมูลก่อน", "พบรายการแก้ไขที่ยังไม่ได้บันทึก กรุณากดปุ่ม 'บันทึกทั้งหมด' ก่อนส่งขออนุมัติ");
      return;
    }

    const result = await showConfirm({
      title: "ยืนยันการส่งขออนุมัติเงินเดือน",
      text: "คุณต้องการส่งรอบเงินเดือนนี้เพื่อขออนุมัติใช่หรือไม่? เมื่อส่งแล้วสถานะจะเปลี่ยนเป็น 'รอการอนุมัติ' และจะไม่สามารถแก้ไขตัวเลขในตารางได้",
      icon: "warning",
      confirmButtonText: "ยืนยันส่งขออนุมัติ",
      confirmButtonColor: "#d97706",
    });

    if (!result.isConfirmed) return;

    setRequestingApproval(true);
    const toastId = toast.loading("กำลังส่งขออนุมัติ...");
    try {
      const token = Cookies.get("token");
      await axios.patch(`${API_URL}/payroll/records/${id}/request-approval`, {}, {
        headers: { Authorization: `Bearer ${token}` }
      });
      toast.dismiss(toastId);
      showSuccess("ส่งคำขออนุมัติสำเร็จ", "ระบบได้ส่งรอบเงินเดือนเพื่อรอผู้บริหารพิจารณาอนุมัติเรียบร้อยแล้ว");
      fetchData();
    } catch (err: any) {
      toast.dismiss(toastId);
      showError("เกิดข้อผิดพลาด", err.response?.data?.message || "ไม่สามารถส่งขออนุมัติได้");
    } finally {
      setRequestingApproval(false);
    }
  };

  const handleApprovePayroll = async () => {
    // 1. Pre-validation check: Check if current approver has linked employee and signatureUrl
    try {
      const token = Cookies.get("token");
      const meRes = await axios.get(`${API_URL}/users/me`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      const me = meRes.data;

      if (!me?.employee) {
        const goSetup = await showConfirm({
          title: "⚠️ บัญชียังไม่ได้ผูกกับพนักงาน",
          text: "บัญชีผู้ใช้งานของคุณยังไม่ได้ผูกกับประวัติบุคลากรในระบบ จึงไม่สามารถระบุชื่อและตำแหน่งผู้อนุมัติบนเอกสารได้\n\nต้องการไปที่หน้า 'จัดการผู้ใช้งาน' เพื่อผูกบัญชีก่อนหรือไม่?",
          icon: "warning",
          confirmButtonText: "ไปยังหน้าจัดการผู้ใช้งาน",
          confirmButtonColor: "#2563eb",
          cancelButtonText: "ยกเลิก"
        });
        if (goSetup.isConfirmed) {
          router.push("/users");
        }
        return;
      }

      if (!me?.signatureUrl) {
        const goSetup = await showConfirm({
          title: "⚠️ ยังไม่มีลายเซ็นดิจิทัลในระบบ",
          text: `บัญชีของคุณ (${me.employee.firstName} ${me.employee.lastName}) ยังไม่ได้อัปโหลดไฟล์ลายเซ็นดิจิทัลเพื่อใช้ประทับตราอนุมัติสลิปเงินเดือน\n\nต้องการไปที่หน้า 'จัดการผู้ใช้งาน' เพื่ออัปโหลดลายเซ็นก่อนหรือไม่?`,
          icon: "warning",
          confirmButtonText: "ไปยังหน้าจัดการผู้ใช้งาน",
          confirmButtonColor: "#2563eb",
          cancelButtonText: "ยกเลิก"
        });
        if (goSetup.isConfirmed) {
          router.push("/users");
        }
        return;
      }
    } catch (e) {
      // If /users/me check fails or network issue, fallback to normal confirmation and let backend guard validate
    }

    const result = await showConfirm({
      title: "ยืนยันการอนุมัติการจ่ายเงินเดือน",
      text: "คุณต้องการอนุมัติการจ่ายเงินเดือนประจำรอบนี้ใช่หรือไม่? เมื่ออนุมัติแล้วข้อมูลจะเข้าสู่สถานะ 'อนุมัติแล้ว' อย่างเป็นทางการ และลายเซ็นของคุณจะถูกประทับลงในสลิปเงินเดือน",
      icon: "question",
      confirmButtonText: "ยืนยันอนุมัติเงินเดือน",
      confirmButtonColor: "#059669",
    });

    if (!result.isConfirmed) return;

    setApproving(true);
    const toastId = toast.loading("กำลังอนุมัติเงินเดือน...");
    try {
      const token = Cookies.get("token");
      await axios.patch(`${API_URL}/payroll/records/${id}/approve`, {}, {
        headers: { Authorization: `Bearer ${token}` }
      });
      toast.dismiss(toastId);
      showSuccess("อนุมัติเงินเดือนเรียบร้อยแล้ว", "ระบบบันทึกการอนุมัติเงินเดือนและลายเซ็นอย่างเป็นทางการแล้ว");
      fetchData();
    } catch (err: any) {
      toast.dismiss(toastId);
      const errMsg = err.response?.data?.message || "ไม่สามารถอนุมัติเงินเดือนได้";
      if (errMsg.includes("ยังไม่ได้ผูกกับ") || errMsg.includes("ยังไม่ได้อัปโหลดลายเซ็น")) {
        const goSetup = await showConfirm({
          title: "⚠️ ข้อมูลผู้อนุมัติยังไม่สมบูรณ์",
          text: `${errMsg}\n\nต้องการไปยังหน้า 'จัดการผู้ใช้งาน' เพื่อตั้งค่าทันทีหรือไม่?`,
          icon: "warning",
          confirmButtonText: "ไปยังหน้าจัดการผู้ใช้งาน",
          confirmButtonColor: "#2563eb",
          cancelButtonText: "ยกเลิก"
        });
        if (goSetup.isConfirmed) {
          router.push("/users");
        }
      } else {
        showError("เกิดข้อผิดพลาด", errMsg);
      }
    } finally {
      setApproving(false);
    }
  };

  const handleDeletePayroll = async () => {
    if (!id || !record) return;
    if (record.status === 'APPROVED' || record.status === 'PAID') {
      showError("ไม่สามารถลบได้", "รอบเงินเดือนที่ได้รับการอนุมัติแล้ว ไม่สามารถลบได้");
      return;
    }

    const roundNum = record.round || 1;
    const roundLabel = record.roundName || (roundNum === 1 ? 'รอบปกติ' : `งวดที่ ${roundNum}`);
    const monthLabel = `${monthNames[record.month - 1]} ${record.year + 543}`;

    const result = await showConfirm({
      title: "ยืนยันการลบรอบเงินเดือนนี้",
      text: `คุณต้องการลบรอบเงินเดือน ${monthLabel} (${roundLabel}) ใช่หรือไม่? ข้อมูลตัวเลขและรายการในงวดนี้ทั้งหมดจะถูกลบและไม่สามารถกู้คืนได้`,
      icon: "warning",
      confirmButtonText: "ยืนยันลบข้อมูล",
      confirmButtonColor: "#dc2626",
    });

    if (!result.isConfirmed) return;

    setDeletingRecord(true);
    const toastId = toast.loading("กำลังลบรอบเงินเดือน...");
    try {
      const token = Cookies.get("token");
      await axios.delete(`${API_URL}/payroll/records/${id}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      toast.dismiss(toastId);
      showSuccess("ลบข้อมูลสำเร็จ", `ลบรอบเงินเดือน ${monthLabel} (${roundLabel}) เรียบร้อยแล้ว`);
      router.push('/payroll');
    } catch (err: any) {
      toast.dismiss(toastId);
      showError("เกิดข้อผิดพลาด", err.response?.data?.message || "ไม่สามารถลบรอบเงินเดือนได้");
      setDeletingRecord(false);
    }
  };

  const handleRequestEdit = async () => {
    if (!requestEditReason.trim()) {
      toast.error("กรุณาระบุเหตุผลในการขอแก้ไข");
      return;
    }

    setSubmittingEditRequest(true);
    const toastId = toast.loading("กำลังส่งคำขอแก้ไข...");
    try {
      const token = Cookies.get("token");
      await axios.patch(`${API_URL}/payroll/records/${id}/request-edit`, {
        reason: requestEditReason.trim()
      }, {
        headers: { Authorization: `Bearer ${token}` }
      });
      toast.dismiss(toastId);
      setRequestEditOpen(false);
      setRequestEditReason("");
      showSuccess("ส่งคำขอแก้ไขสำเร็จ", "ระบบได้ส่งคำขอแก้ไขไปยังผู้บริหารเรียบร้อยแล้ว เมื่อได้รับการอนุมัติสถานะจะเปลี่ยนกลับเป็นฉบับร่างเพื่อให้แก้ไขได้");
      fetchData();
    } catch (err: any) {
      toast.dismiss(toastId);
      showError("เกิดข้อผิดพลาด", err.response?.data?.message || "ไม่สามารถส่งคำขอแก้ไขได้");
    } finally {
      setSubmittingEditRequest(false);
    }
  };

  const handleGrantEdit = async () => {
    const result = await showConfirm({
      title: "อนุญาตให้แก้ไขเงินเดือน",
      text: "คุณต้องการอนุญาตให้แก้ไขเงินเดือนรอบนี้ใช่หรือไม่? เมื่ออนุญาตแล้วสถานะจะถูกเปลี่ยนกลับเป็น 'ฉบับร่าง (DRAFT)' เพื่อให้เจ้าหน้าที่สามารถแก้ไขตัวเลขได้",
      icon: "warning",
      confirmButtonText: "ยินยอมให้แก้ไข",
      confirmButtonColor: "#ea580c",
    });

    if (!result.isConfirmed) return;

    setGrantingEdit(true);
    const toastId = toast.loading("กำลังดำเนินการ...");
    try {
      const token = Cookies.get("token");
      await axios.patch(`${API_URL}/payroll/records/${id}/grant-edit`, {}, {
        headers: { Authorization: `Bearer ${token}` }
      });
      toast.dismiss(toastId);
      showSuccess("ปลดล็อกสำเร็จ", "สถานะถูกเปลี่ยนเป็น 'ฉบับร่าง' เรียบร้อยแล้ว สามารถแก้ไขตัวเลขในตารางได้");
      fetchData();
    } catch (err: any) {
      toast.dismiss(toastId);
      showError("เกิดข้อผิดพลาด", err.response?.data?.message || "ไม่สามารถปลดล็อกได้");
    } finally {
      setGrantingEdit(false);
    }
  };

  const handleRejectEdit = async () => {
    const result = await showConfirm({
      title: "ปฏิเสธคำขอแก้ไขเงินเดือน",
      text: "คุณต้องการปฏิเสธคำขอแก้ไขและคงสถานะเป็น 'อนุมัติแล้ว' ใช่หรือไม่?",
      icon: "question",
      confirmButtonText: "ปฏิเสธคำขอ",
      confirmButtonColor: "#4b5563",
    });

    if (!result.isConfirmed) return;

    setRejectingEdit(true);
    const toastId = toast.loading("กำลังดำเนินการ...");
    try {
      const token = Cookies.get("token");
      await axios.patch(`${API_URL}/payroll/records/${id}/reject-edit`, {}, {
        headers: { Authorization: `Bearer ${token}` }
      });
      toast.dismiss(toastId);
      showSuccess("ดำเนินการสำเร็จ", "ปฏิเสธคำขอแก้ไขเรียบร้อยแล้ว สถานะยังคงเป็น 'อนุมัติแล้ว'");
      fetchData();
    } catch (err: any) {
      toast.dismiss(toastId);
      showError("เกิดข้อผิดพลาด", err.response?.data?.message || "เกิดข้อผิดพลาด");
    } finally {
      setRejectingEdit(false);
    }
  };

  const openHistoryModal = async () => {
    setHistoryOpen(true);
    setLoadingHistory(true);
    try {
      const token = Cookies.get("token");
      const res = await axios.get(`${API_URL}/payroll/records/${id}/audit-logs`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      setAuditLogs(res.data);
    } catch (err) {
      console.error(err);
      toast.error("ดึงประวัติการทำรายการไม่สำเร็จ");
    } finally {
      setLoadingHistory(false);
    }
  };

  const handleSaveAll = async () => {
    if (modifiedRows.size === 0 || !id || record?.status !== 'DRAFT') return;
    setSavingGlobal(true);
    const toastId = toast.loading("กำลังบันทึกข้อมูล...");
    try {
      const token = Cookies.get("token");
      const promises = Array.from(modifiedRows).map(empId => {
         const txToSave = Object.keys(gridData[empId] || {})
           .filter(payItemId => {
              const val = gridData[empId][payItemId];
              return val !== undefined && val !== '' && !isNaN(Number(val));
           })
           .map(payItemId => ({
             payItemId,
             amount: Number(gridData[empId][payItemId])
           }));
         
         return axios.patch(`${API_URL}/payroll/records/${id}/employee/${empId}`, {
           transactions: txToSave
         }, { headers: { Authorization: `Bearer ${token}` } });
      });

      await Promise.all(promises);
      setModifiedRows(new Set());
      toast.success("บันทึกข้อมูลเรียบร้อยแล้ว", { id: toastId });
      fetchData();
    } catch (e: any) {
      toast.error("เกิดข้อผิดพลาดในการบันทึก", { id: toastId });
    } finally {
      setSavingGlobal(false);
    }
  };

  const handleExportExcel = async () => {
    if (!id) return;
    setIsExportingExcel(true);
    const toastId = toast.loading("กำลังสร้างไฟล์ Excel...");
    try {
      const token = Cookies.get("token");
      const employeeIds = filteredEmployees.map(e => e.employeeId);
      const res = await axios.post(`${API_URL}/payroll/records/${id}/export/excel`, { employeeIds }, { headers: { Authorization: `Bearer ${token}` }, responseType: 'blob' });
      const url = window.URL.createObjectURL(new Blob([res.data]));
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', `Payroll_${id}.xlsx`);
      document.body.appendChild(link);
      link.click();
      toast.success("ดาวน์โหลดไฟล์ Excel สำเร็จ", { id: toastId });
    } catch (e: any) {
      let errorMessage = e.message;
      if (e.response?.data instanceof Blob) {
        try {
          const text = await e.response.data.text();
          const json = JSON.parse(text);
          errorMessage = json.message || text;
        } catch (err) {
          try { errorMessage = await e.response.data.text(); } catch (err2) {}
        }
      } else if (e.response?.data?.message) {
        errorMessage = e.response.data.message;
      }
      toast.error(`ไม่สามารถดาวน์โหลดไฟล์ Excel ได้: ${errorMessage}`, { id: toastId });
    } finally {
      setIsExportingExcel(false);
    }
  };

  const handleExportPdf = async () => {
    if (!id) return;
    setIsExportingPdf(true);
    const toastId = toast.loading("กำลังสร้างสลิปเงินเดือน (PDF)...");
    try {
      const token = Cookies.get("token");
      const employeeIds = filteredEmployees.map(e => e.employeeId);
      const res = await axios.post(`${API_URL}/payroll/records/${id}/export/pdf`, { employeeIds }, { headers: { Authorization: `Bearer ${token}` }, responseType: 'blob' });
      const url = window.URL.createObjectURL(new Blob([res.data], { type: 'application/pdf' }));
      window.open(url);
      toast.success("สร้างสลิปเงินเดือนสำเร็จ", { id: toastId });
    } catch (e: any) {
      let errorMessage = e.message;
      if (e.response?.data instanceof Blob) {
        try {
          const text = await e.response.data.text();
          const json = JSON.parse(text);
          errorMessage = json.message || text;
        } catch (err) {
          try { errorMessage = await e.response.data.text(); } catch (err2) {}
        }
      } else if (e.response?.data?.message) {
        errorMessage = e.response.data.message;
      }
      toast.error(`ไม่สามารถดาวน์โหลดไฟล์ PDF ได้: ${errorMessage}`, { id: toastId });
    } finally {
      setIsExportingPdf(false);
    }
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (record?.status !== 'DRAFT') return;
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (evt) => {
      try {
        const bstr = evt.target?.result;
        const workbook = XLSX.read(bstr, { type: 'binary' });
        const wsname = workbook.SheetNames[0];
        const ws = workbook.Sheets[wsname];
        const data = XLSX.utils.sheet_to_json(ws, { header: 1, defval: "" }) as any[][];
        
        if (!data || data.length < 2) throw new Error("ไฟล์ Excel ไม่มีข้อมูลที่ถูกต้อง");

        const headers = data[0]; 
        const empCodeIndex = headers.indexOf('รหัสพนักงาน');
        if (empCodeIndex === -1) throw new Error("ไม่พบคอลัมน์ 'รหัสพนักงาน' ในแถวที่ 1 ของไฟล์ Excel");

        const colToPayItem: Record<number, string> = {};
        headers.forEach((h, idx) => {
           const match = allPayItems.find(p => p.name === String(h).trim());
           if (match) colToPayItem[idx] = match.id;
        });

        const newGrid = JSON.parse(JSON.stringify(gridData));
        let modifiedCount = 0;
        const errors: string[] = [];
        const pendingModifiedRows = new Set<string>();

        for (let i = 1; i < data.length; i++) {
           const row = data[i];
           if (!row || row.length === 0) continue;
           
           const empCode = row[empCodeIndex];
           if (!empCode) continue;

           const emp = employeeList.find(e => e.employeeCode === empCode);
           if (!emp) {
             errors.push(`แถวที่ ${i+1}: ไม่พบรหัสพนักงาน ${empCode} ในระบบ`);
             continue;
           }

           let rowModified = false;
           Object.keys(colToPayItem).forEach(colIdxStr => {
              const colIdx = Number(colIdxStr);
              const payItemId = colToPayItem[colIdx];
              let excelVal = row[colIdx];
              
              const currentVal = newGrid[emp.employeeId]?.[payItemId] || '';
              
              const normExcel = String(excelVal).trim();
              const normCurrent = String(currentVal).trim();
              
              const numExcel = normExcel === '' ? 0 : Number(normExcel.replace(/,/g, ''));
              const numCurrent = normCurrent === '' ? 0 : Number(normCurrent.replace(/,/g, ''));

              if (!isNaN(numExcel) && numExcel !== numCurrent) {
                 if (!newGrid[emp.employeeId]) newGrid[emp.employeeId] = {};
                 newGrid[emp.employeeId][payItemId] = numExcel === 0 ? '' : numExcel.toString();
                 rowModified = true;
              }
           });

           if (rowModified) {
              modifiedCount++;
              pendingModifiedRows.add(emp.employeeId);
           }
        }

        setPendingGridData(newGrid);
        setImportSummary({ modifiedCount, newCount: 0, errors });
        setImportPreviewOpen(true);
        (window as any).__pendingModified = pendingModifiedRows;

      } catch (err: any) {
        toast.error("เกิดข้อผิดพลาดในการอ่านไฟล์: " + err.message);
      } finally {
        if (fileInputRef.current) fileInputRef.current.value = '';
      }
    };
    reader.readAsBinaryString(file);
  };

  const confirmImport = () => {
    if (pendingGridData) {
      setGridData(pendingGridData);
      const pendingMods = (window as any).__pendingModified as Set<string>;
      if (pendingMods) {
        setModifiedRows(prev => new Set([...prev, ...pendingMods]));
      }
    }
    setImportPreviewOpen(false);
    setPendingGridData(null);
    toast.success("นำเข้าตัวเลขสำเร็จ! อย่าลืมกด บันทึกทั้งหมด เพื่อยืนยัน");
  };

  // Computations
  const incomeItems = allPayItems.filter(p => p.type === 'INCOME');
  const deductionItems = allPayItems.filter(p => p.type === 'DEDUCTION');

  let filteredEmployees = employeeList.filter(emp => {
    if (filterType !== "ALL" && emp.employeeType?.id !== filterType) return false;
    if (debouncedSearch) {
      const searchLower = debouncedSearch.toLowerCase();
      const code = String(emp.employeeCode || '').toLowerCase();
      const first = String(emp.firstName || '').toLowerCase();
      const last = String(emp.lastName || '').toLowerCase();
      return first.includes(searchLower) || last.includes(searchLower) || code.includes(searchLower);
    }
    return true;
  });

  filteredEmployees.sort((a, b) => {
    let aValue: any = a.employeeCode || '';
    let bValue: any = b.employeeCode || '';

    if (sortConfig.key === 'name') {
       aValue = a.firstName || ''; bValue = b.firstName || '';
    } else if (sortConfig.key === 'type') {
       aValue = getDisplayName(a.employeeType); bValue = getDisplayName(b.employeeType);
    } else if (sortConfig.key === 'position') {
       aValue = getDisplayName(a.position); bValue = getDisplayName(b.position);
    } else if (sortConfig.key === 'net') {
       let aInc=0, aDed=0, bInc=0, bDed=0;
       incomeItems.forEach(i => aInc += Number(gridData[a.employeeId]?.[i.id] || 0));
       deductionItems.forEach(i => aDed += Number(gridData[a.employeeId]?.[i.id] || 0));
       incomeItems.forEach(i => bInc += Number(gridData[b.employeeId]?.[i.id] || 0));
       deductionItems.forEach(i => bDed += Number(gridData[b.employeeId]?.[i.id] || 0));
       aValue = aInc - aDed;
       bValue = bInc - bDed;
    }

    if (typeof aValue === 'string' && typeof bValue === 'string') {
       const cmp = aValue.localeCompare(bValue, 'th');
       return sortConfig.direction === 'asc' ? cmp : -cmp;
    }

    if (aValue < bValue) return sortConfig.direction === 'asc' ? -1 : 1;
    if (aValue > bValue) return sortConfig.direction === 'asc' ? 1 : -1;
    return 0;
  });

  const computeColTotal = (payItemId: string) => {
     let sum = 0;
     filteredEmployees.forEach(emp => {
        sum += Number(gridData[emp.employeeId]?.[payItemId] || 0);
     });
     return sum;
  };

  const computeNetTotal = () => {
     let sum = 0;
     filteredEmployees.forEach(emp => {
        let inc = 0, ded = 0;
        incomeItems.forEach(i => inc += Number(gridData[emp.employeeId]?.[i.id] || 0));
        deductionItems.forEach(i => ded += Number(gridData[emp.employeeId]?.[i.id] || 0));
        sum += (inc - ded);
     });
     return sum;
  };

  const isEditable = record?.status === 'DRAFT' && Boolean(isFinanceOrAdmin);

  const renderStatusBadge = () => {
    if (!record) return null;
    switch (record.status) {
      case 'DRAFT':
        return (
          <Badge variant="outline" className="bg-gray-100 text-gray-800 border-gray-300 font-semibold px-2.5 py-1 flex items-center gap-1.5 shadow-sm">
            <Edit className="w-3.5 h-3.5 text-gray-600" /> ฉบับร่าง
          </Badge>
        );
      case 'PENDING_APPROVAL':
        return (
          <Badge variant="outline" className="bg-amber-100 text-amber-900 border-amber-300 font-semibold px-2.5 py-1 flex items-center gap-1.5 shadow-sm">
            <Clock className="w-3.5 h-3.5 text-amber-700 animate-spin" /> รอการอนุมัติ
          </Badge>
        );
      case 'APPROVED':
        return (
          <Badge variant="outline" className="bg-emerald-100 text-emerald-900 border-emerald-300 font-semibold px-2.5 py-1 flex items-center gap-1.5 shadow-sm">
            <CheckCircle className="w-3.5 h-3.5 text-emerald-700" /> อนุมัติแล้ว
          </Badge>
        );
      case 'EDIT_REQUESTED':
        return (
          <Badge variant="outline" className="bg-orange-100 text-orange-900 border-orange-300 font-semibold px-2.5 py-1 flex items-center gap-1.5 shadow-sm">
            <AlertCircle className="w-3.5 h-3.5 text-orange-700" /> ร้องขอแก้ไข
          </Badge>
        );
      default:
        return <Badge variant="outline">{record.status}</Badge>;
    }
  };

  const monthNames = ["มกราคม", "กุมภาพันธ์", "มีนาคม", "เมษายน", "พฤษภาคม", "มิถุนายน", "กรกฎาคม", "สิงหาคม", "กันยายน", "ตุลาคม", "พฤศจิกายน", "ธันวาคม"];

  return (
    <div className="fixed top-14 left-0 lg:left-[280px] right-0 bottom-0 bg-[#f0f2f5] flex flex-col p-2 lg:p-4 z-30">
      <div className="flex justify-between items-center mb-2 flex-shrink-0">
        <div className="flex items-center gap-3">
          <Button variant="ghost" size="icon" onClick={() => router.push('/payroll')} className="h-8 w-8">
            <ArrowLeft className="h-4 w-4" />
          </Button>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-xl font-bold">รายละเอียดการจ่ายเงินเดือน</h1>
              {record && (
                <span className="text-xs font-semibold text-blue-900 bg-blue-100 border border-blue-200 px-2.5 py-0.5 rounded-md">
                  {monthNames[record.month - 1]} {record.year + 543} (งวดที่ {record.round || 1}: {record.roundName || (record.round === 1 ? 'รอบปกติ' : `งวดที่ ${record.round || 1}`)})
                </span>
              )}
            </div>
          </div>
          {renderStatusBadge()}
        </div>
        <div className="flex gap-2 items-center">
          {isEditable && (
            <Button 
              className={`h-8 text-xs ${modifiedRows.size > 0 ? 'bg-[#1877f2] hover:bg-[#166fe5] animate-pulse' : 'bg-gray-400'} text-white`} 
              onClick={handleSaveAll}
              disabled={modifiedRows.size === 0 || savingGlobal}
            >
              <Save className="mr-1 h-3 w-3" /> 
              {savingGlobal ? "บันทึก..." : `บันทึกทั้งหมด (${modifiedRows.size})`}
            </Button>
          )}

          {record?.status === 'DRAFT' && isFinanceOrAdmin && (
            <Button 
              className="h-8 text-xs bg-amber-600 hover:bg-amber-700 text-white font-medium shadow-sm"
              onClick={handleRequestApproval}
              disabled={requestingApproval || savingGlobal}
            >
              <Send className="mr-1 h-3 w-3" /> 
              {requestingApproval ? "กำลังส่ง..." : "ส่งขออนุมัติ"}
            </Button>
          )}

          {record?.status === 'PENDING_APPROVAL' && isExecutiveOrAdmin && (
            <Button 
              className="h-8 text-xs bg-emerald-600 hover:bg-emerald-700 text-white font-semibold shadow-sm animate-pulse"
              onClick={handleApprovePayroll}
              disabled={approving}
            >
              <Check className="mr-1 h-3.5 w-3.5" /> 
              {approving ? "กำลังอนุมัติ..." : "อนุมัติเงินเดือน"}
            </Button>
          )}

          {record?.status === 'APPROVED' && isFinanceOrAdmin && (
            <Button 
              variant="outline"
              className="h-8 text-xs border-amber-400 text-amber-900 bg-amber-50 hover:bg-amber-100 hover:text-amber-950 font-medium shadow-sm"
              onClick={() => setRequestEditOpen(true)}
              title="ส่งคำขอแก้ไขข้อมูลเงินเดือนให้ผู้บริหารพิจารณา"
            >
              <AlertCircle className="mr-1 h-3.5 w-3.5 text-amber-600" />
              ขอแก้ไขข้อมูล
            </Button>
          )}

          <Button 
            variant="outline"
            className="h-8 text-xs border-blue-200 text-blue-700 bg-blue-50 hover:bg-blue-100 hover:text-blue-800 shadow-sm"
            onClick={openHistoryModal}
            title="ดูประวัติการทำรายการและ Timeline ย้อนหลัง"
          >
            <History className="mr-1 h-3.5 w-3.5 text-blue-600" />
            ดูประวัติ
          </Button>

          <div className="w-px h-8 bg-gray-300 mx-1"></div>
          <Button className="h-8 text-xs bg-red-600 hover:bg-red-700 text-white" onClick={handleExportPdf} disabled={isExportingPdf}>
            <Download className="mr-1 h-3 w-3" /> {isExportingPdf ? "กำลังสร้าง PDF..." : "สลิป (PDF)"}
          </Button>
          <Button className="h-8 text-xs bg-green-600 hover:bg-green-700 text-white" onClick={handleExportExcel} disabled={isExportingExcel}>
            <Download className="mr-1 h-3 w-3" /> {isExportingExcel ? "กำลังส่งออก..." : "Export Excel"}
          </Button>

          {record && isFinanceOrAdmin && record.status !== 'APPROVED' && record.status !== 'PAID' && (
            <Button 
              variant="outline"
              className="h-8 text-xs border-red-300 text-red-700 bg-red-50 hover:bg-red-100 hover:text-red-800"
              onClick={handleDeletePayroll}
              disabled={deletingRecord || savingGlobal}
              title="ลบรอบเงินเดือนนี้"
            >
              <Trash2 className="mr-1 h-3 w-3 text-red-600" />
              {deletingRecord ? "กำลังลบ..." : "ลบรอบนี้"}
            </Button>
          )}
        </div>
      </div>

      {/* Alert Banner for EDIT_REQUESTED */}
      {record?.status === 'EDIT_REQUESTED' && (
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between bg-amber-50 border-l-4 border-amber-500 p-3 rounded-r-md shadow-sm mb-2 gap-3 flex-shrink-0">
          <div className="flex items-start gap-2.5">
            <AlertCircle className="w-5 h-5 text-amber-600 flex-shrink-0 mt-0.5" />
            <div>
              <div className="flex items-center gap-2">
                <span className="font-bold text-amber-900 text-sm">รอบเงินเดือนนี้อยู่ในสถานะ "ร้องขอแก้ไข"</span>
                {record.editRequestedAt && (
                  <span className="text-xs text-amber-700">
                    ({new Date(record.editRequestedAt).toLocaleDateString('th-TH', { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })})
                  </span>
                )}
              </div>
              <p className="text-xs text-amber-800 mt-0.5">
                <span className="font-semibold">เหตุผล:</span> {record.editRequestReason || "ขอแก้ไขข้อมูลเงินเดือน"}
              </p>
            </div>
          </div>

          {isExecutiveOrAdmin ? (
            <div className="flex items-center gap-2 flex-shrink-0 self-end sm:self-center">
              <Button 
                size="sm" 
                className="h-8 text-xs bg-amber-600 hover:bg-amber-700 text-white font-semibold shadow-sm"
                onClick={handleGrantEdit}
                disabled={grantingEdit || rejectingEdit}
              >
                <Check className="w-3.5 h-3.5 mr-1" />
                {grantingEdit ? "กำลังปลดล็อก..." : "อนุญาตให้แก้ไข (ปลดล็อก DRAFT)"}
              </Button>
              <Button 
                variant="outline" 
                size="sm" 
                className="h-8 text-xs border-gray-300 text-gray-700 hover:bg-gray-100"
                onClick={handleRejectEdit}
                disabled={grantingEdit || rejectingEdit}
              >
                {rejectingEdit ? "กำลังปฏิเสธ..." : "ปฏิเสธคำขอ"}
              </Button>
            </div>
          ) : (
            <span className="text-xs font-medium text-amber-800 bg-amber-100/90 px-2.5 py-1 rounded border border-amber-300">
              รอผู้บริหารพิจารณาอนุญาตให้แก้ไข
            </span>
          )}
        </div>
      )}

      {/* Headcount Movement Summary Banner */}
      {headcountSummary && (
        <div className="bg-white border rounded-lg p-2.5 px-3 mb-2 shadow-sm flex flex-wrap items-center justify-between gap-3 text-xs flex-shrink-0">
          <div className="flex items-center gap-3 flex-wrap">
            <div className="flex items-center gap-1.5 font-bold text-gray-800">
              <Users className="w-4 h-4 text-blue-600" />
              <span>พนักงานในงวดนี้:</span>
              <span className="text-sm text-blue-700 font-extrabold">{headcountSummary.totalCurrentCount}</span>
              <span className="text-gray-500 font-normal">คน</span>
            </div>

            {headcountSummary.previousRecord && (
              <span className="text-[11px] text-gray-500 border-l pl-3 hidden sm:inline">
                เทียบกับรอบก่อน ({monthNames[headcountSummary.previousRecord.month - 1]} {headcountSummary.previousRecord.year + 543}: {headcountSummary.previousRecord.totalCount} คน)
              </span>
            )}

            <div className="flex items-center gap-2">
              <button 
                type="button"
                onClick={() => {
                  if (headcountSummary.newHiresCount > 0) {
                    setHeadcountModalTab('new_hires');
                    setHeadcountModalOpen(true);
                  }
                }}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full font-semibold border transition-colors ${
                  headcountSummary.newHiresCount > 0 
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-300 hover:bg-emerald-100 cursor-pointer shadow-xs' 
                    : 'bg-gray-50 text-gray-400 border-gray-200 cursor-default'
                }`}
                title={headcountSummary.newHiresCount > 0 ? "คลิกเพื่อดูรายชื่อพนักงานเข้าใหม่" : "ไม่มีพนักงานเข้าใหม่"}
              >
                <UserPlus className="w-3.5 h-3.5" />
                <span>เข้าใหม่ +{headcountSummary.newHiresCount} คน</span>
              </button>

              <button 
                type="button"
                onClick={() => {
                  if (headcountSummary.resignedCount > 0) {
                    setHeadcountModalTab('resigned');
                    setHeadcountModalOpen(true);
                  }
                }}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full font-semibold border transition-colors ${
                  headcountSummary.resignedCount > 0 
                    ? 'bg-rose-50 text-rose-700 border-rose-300 hover:bg-rose-100 cursor-pointer shadow-xs' 
                    : 'bg-gray-50 text-gray-400 border-gray-200 cursor-default'
                }`}
                title={headcountSummary.resignedCount > 0 ? "คลิกเพื่อดูรายชื่อพนักงานที่ลาออก" : "ไม่มีพนักงานลาออก"}
              >
                <UserMinus className="w-3.5 h-3.5" />
                <span>ลาออก -{headcountSummary.resignedCount} คน</span>
              </button>
            </div>
          </div>

          {headcountSummary.payPeriod?.start && (
            <div className="flex items-center gap-1.5 text-gray-600 bg-gray-50 px-2.5 py-1 rounded border border-gray-200 text-[11px]">
              <Calendar className="w-3.5 h-3.5 text-gray-500" />
              <span>รอบการทำงาน:</span>
              <span className="font-semibold text-gray-800">
                {new Date(headcountSummary.payPeriod.start).toLocaleDateString('th-TH', { day: 'numeric', month: 'short' })} - {new Date(headcountSummary.payPeriod.end).toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: 'numeric' })}
              </span>
            </div>
          )}
        </div>
      )}

      <div className="flex gap-4 mb-2 items-center text-sm flex-shrink-0 bg-white p-2 rounded-md shadow-sm border">
         <div className="relative w-64">
            <Search className="absolute left-2 top-2 h-4 w-4 text-gray-400" />
            <Input className="h-8 pl-8 text-xs" placeholder="ค้นหาชื่อ/รหัสพนักงาน..." value={searchTerm} onChange={e => setSearchTerm(e.target.value)} />
         </div>
         <div className="flex items-center gap-2">
            <Label className="text-xs font-semibold whitespace-nowrap">ประเภท:</Label>
            <select className="h-8 border rounded px-2 text-xs bg-gray-50 focus:outline-none focus:ring-1 focus:ring-blue-500" value={filterType} onChange={e => setFilterType(e.target.value)}>
               <option value="ALL">ทั้งหมด (All)</option>
               {employeeTypes.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
         </div>
         <div className="flex items-center gap-2">
            <Label className="text-xs font-semibold whitespace-nowrap">เรียงลำดับ:</Label>
            <select className="h-8 border rounded px-2 text-xs bg-gray-50 focus:outline-none focus:ring-1 focus:ring-blue-500" value={`${sortConfig.key}|${sortConfig.direction}`} onChange={e => {
               const [key, dir] = e.target.value.split('|');
               setSortConfig({ key, direction: dir as any });
            }}>
               <option value="code|asc">รหัสพนักงาน (A-Z)</option>
               <option value="name|asc">ชื่อ (ก-ฮ)</option>
               <option value="type|asc">ประเภทพนักงาน (ก-ฮ)</option>
               <option value="position|asc">ตำแหน่ง (ก-ฮ)</option>
               <option value="net|desc">รับสุทธิ (มากไปน้อย)</option>
               <option value="net|asc">รับสุทธิ (น้อยไปมาก)</option>
            </select>
         </div>
         
         <input type="file" accept=".xlsx, .xls" className="hidden" ref={fileInputRef} onChange={handleFileUpload} />
         <Button 
           variant="outline" 
           className="h-8 text-xs ml-auto border-green-300 text-green-700 bg-green-50 hover:bg-green-100" 
           onClick={() => fileInputRef.current?.click()}
           disabled={!isEditable}
           title={!isEditable ? "ไม่สามารถนำเข้าข้อมูลได้ในสถานะที่ไม่อนุญาตให้แก้ไข" : "นำเข้าตัวเลขจากไฟล์ Excel"}
         >
            <Upload className="h-3 w-3 mr-1" /> นำเข้า Excel (Import)
         </Button>
      </div>

      {loading ? (
        <div className="text-center py-20 text-gray-500 bg-white rounded-md flex-1 flex items-center justify-center">
          <div className="flex flex-col items-center gap-2">
            <Clock className="w-8 h-8 text-blue-500 animate-spin" />
            <span className="text-sm font-medium">กำลังโหลดข้อมูลตาราง...</span>
          </div>
        </div>
      ) : employeeList.length === 0 ? (
        <div className="text-center py-20 text-gray-500 bg-white rounded-md flex-1 flex items-center justify-center">
          <span className="text-sm font-medium">ไม่พบรายการเงินเดือน</span>
        </div>
      ) : (
        <div className="border rounded-md shadow-sm bg-white flex flex-col flex-1 overflow-hidden relative">
          <div className="overflow-auto flex-1 relative">
            <table className="border-collapse h-max w-full text-sm" style={{ width: 'max-content' }}>
              <TableHeader className="sticky top-0 z-40 bg-gray-200">
                <TableRow>
                  <TableHead rowSpan={2} className="border border-gray-300 p-1 text-center sticky left-0 top-0 z-50 bg-gray-200 min-w-[30px] w-[30px]">ที่</TableHead>
                  <TableHead rowSpan={2} className="border border-gray-300 p-1 text-center sticky left-[30px] top-0 z-50 bg-gray-200 min-w-[150px] w-[150px]">รหัส - ชื่อพนักงาน</TableHead>
                  <TableHead rowSpan={2} className="border border-gray-300 p-1 text-center sticky left-[180px] top-0 z-50 bg-gray-200 min-w-[80px] w-[80px]">ตำแหน่ง</TableHead>
                  <TableHead rowSpan={2} className="border border-gray-300 p-1 text-center sticky left-[260px] top-0 z-50 bg-gray-200 min-w-[80px] w-[80px] shadow-[1px_0_0_0_#d1d5db]">ประเภท</TableHead>
                  
                  {incomeItems.length > 0 && (
                    <TableHead colSpan={incomeItems.length} className="border border-gray-300 p-1 text-center text-green-900 bg-green-200/90 font-bold sticky top-0 z-40 text-xs">รายรับ (+)</TableHead>
                  )}
                  {deductionItems.length > 0 && (
                    <TableHead colSpan={deductionItems.length} className="border border-gray-300 p-1 text-center text-red-900 bg-red-200/90 font-bold sticky top-0 z-40 text-xs">รายจ่ายและภาษี (-)</TableHead>
                  )}
                  
                  <TableHead rowSpan={2} className="border border-gray-300 p-1 text-center sticky right-[60px] top-0 z-50 bg-gray-200 min-w-[100px] w-[100px] font-bold">รับสุทธิ</TableHead>
                  <TableHead rowSpan={2} className="border border-gray-300 p-1 text-center sticky right-0 top-0 z-50 bg-gray-200 min-w-[60px] w-[60px] shadow-[-1px_0_0_0_#d1d5db] font-bold">จัดการ</TableHead>
                </TableRow>
                <TableRow>
                  {incomeItems.map(item => (
                    <TableHead key={item.id} className="border border-gray-300 p-1 text-center leading-tight text-[11px] bg-green-50 z-40 min-w-[95px] w-[95px] sticky top-[25px]">
                      <div className="truncate" title={item.name}>{item.name}</div>
                    </TableHead>
                  ))}
                  {deductionItems.map(item => (
                    <TableHead key={item.id} className="border border-gray-300 p-1 text-center leading-tight text-[11px] bg-red-50 z-40 min-w-[95px] w-[95px] sticky top-[25px]">
                      <div className="truncate" title={item.name}>{item.name}</div>
                    </TableHead>
                  ))}
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredEmployees.length === 0 ? (
                   <TableRow><TableCell colSpan={4 + incomeItems.length + deductionItems.length + 2} className="text-center py-10 text-gray-400">ไม่มีข้อมูลตามเงื่อนไขที่กรอง</TableCell></TableRow>
                ) : (
                   filteredEmployees.map((emp, index) => {
                     let totalIncome = 0;
                     let totalDeduct = 0;
                     incomeItems.forEach(item => totalIncome += Number(gridData[emp.employeeId]?.[item.id] || 0));
                     deductionItems.forEach(item => totalDeduct += Number(gridData[emp.employeeId]?.[item.id] || 0));
                     const net = totalIncome - totalDeduct;
                     const isModified = modifiedRows.has(emp.employeeId);

                     const posName = getDisplayName(emp.position);
                     const typeName = getDisplayName(emp.employeeType);

                     return (
                       <TableRow key={emp.employeeId} className={`hover:bg-blue-50/50 group ${isModified ? "bg-yellow-50/40" : ""}`}>
                         <TableCell className={`border border-gray-300 p-1 text-center sticky left-0 z-10 ${isModified ? "bg-yellow-50" : "bg-white"} group-hover:bg-blue-50/50 text-[11px] text-gray-500`}>
                           {index + 1}
                         </TableCell>
                         <TableCell className={`border border-gray-300 p-1 sticky left-[30px] z-10 ${isModified ? "bg-yellow-50" : "bg-white"} group-hover:bg-blue-50/50 font-medium truncate min-w-[150px] w-[150px] text-[11px]`} title={`${getEmpCode(emp.employeeCode)} ${getDisplayName(emp.firstName)} ${getDisplayName(emp.lastName)}`}>
                           <span className="text-[#1877f2] font-semibold">{getEmpCode(emp.employeeCode)}</span> {getDisplayName(emp.firstName)} {getDisplayName(emp.lastName)}
                         </TableCell>
                         <TableCell className={`border border-gray-300 p-1 text-center sticky left-[180px] z-10 ${isModified ? "bg-yellow-50" : "bg-white"} group-hover:bg-blue-50/50 truncate min-w-[80px] w-[80px] text-[10px] text-gray-600`} title={posName}>
                           {posName}
                         </TableCell>
                         <TableCell className={`border border-gray-300 p-1 text-center sticky left-[260px] z-10 ${isModified ? "bg-yellow-50" : "bg-white"} group-hover:bg-blue-50/50 truncate min-w-[80px] w-[80px] text-[10px] text-gray-600 shadow-[1px_0_0_0_#e5e7eb]`} title={typeName}>
                           {typeName}
                         </TableCell>
                         
                         {incomeItems.map(item => (
                           <TableCell key={item.id} className={`border border-gray-300 p-0 min-w-[95px] w-[95px] ${isModified ? "bg-yellow-50" : "bg-white"}`}>
                             <Input 
                               type="number" 
                               readOnly={!isEditable}
                               className={`h-7 w-full text-right border-0 rounded-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-green-500 text-green-800 bg-transparent text-[11px] px-1 ${!isEditable ? 'cursor-not-allowed opacity-90' : ''}`}
                               value={gridData[emp.employeeId]?.[item.id] || ''}
                               onChange={(e) => {
                                 if (!isEditable) return;
                                 setGridData(prev => ({...prev, [emp.employeeId]: {...(prev[emp.employeeId]||{}), [item.id]: e.target.value}}));
                                 setModifiedRows(prev => new Set(prev).add(emp.employeeId));
                               }}
                             />
                           </TableCell>
                         ))}
                         
                         {deductionItems.map(item => (
                           <TableCell key={item.id} className={`border border-gray-300 p-0 min-w-[95px] w-[95px] ${isModified ? "bg-yellow-50" : "bg-white"}`}>
                             <Input 
                               type="number" 
                               readOnly={!isEditable}
                               className={`h-7 w-full text-right border-0 rounded-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-red-500 text-red-800 bg-transparent text-[11px] px-1 ${!isEditable ? 'cursor-not-allowed opacity-90' : ''}`}
                               value={gridData[emp.employeeId]?.[item.id] || ''}
                               onChange={(e) => {
                                 if (!isEditable) return;
                                 setGridData(prev => ({...prev, [emp.employeeId]: {...(prev[emp.employeeId]||{}), [item.id]: e.target.value}}));
                                 setModifiedRows(prev => new Set(prev).add(emp.employeeId));
                               }}
                             />
                           </TableCell>
                         ))}
                         
                         <TableCell className={`border border-gray-300 p-1 text-right font-bold text-gray-900 sticky right-[60px] z-10 ${isModified ? "bg-yellow-100" : "bg-gray-100"} group-hover:bg-gray-200 text-[11px] min-w-[100px] w-[100px]`}>
                           {net.toLocaleString(undefined, {minimumFractionDigits: 2, maximumFractionDigits: 2})}
                         </TableCell>
                         <TableCell className={`border border-gray-300 p-1 text-center sticky right-0 z-10 ${isModified ? "bg-yellow-100" : "bg-gray-100"} group-hover:bg-gray-200 shadow-[-1px_0_0_0_#e5e7eb] w-[60px]`}>
                             <Button variant="ghost" size="icon" className="h-6 w-6" onClick={() => setViewingEmp(emp)} title="ดูรายละเอียดรายบุคคล">
                               <Eye className="h-4 w-4 text-blue-600" />
                             </Button>
                           </TableCell>
                         </TableRow>
                     )
                   })
                )}
              </TableBody>
              
              <TableFooter className="sticky bottom-0 z-40 bg-gray-200 font-bold shadow-[0_-1px_0_0_#d1d5db]">
                 <TableRow>
                   <TableCell colSpan={4} className="border border-gray-300 p-1 pr-4 text-right sticky left-0 z-50 bg-gray-200 w-[340px] shadow-[1px_0_0_0_#d1d5db] text-xs">รวมทั้งหมด ({filteredEmployees.length} คน):</TableCell>
                   {incomeItems.map(item => (
                      <TableCell key={item.id} className="border border-gray-300 p-1 text-right text-green-900 bg-green-100 z-40 min-w-[95px] w-[95px] text-[11px]">
                         {computeColTotal(item.id).toLocaleString(undefined, {minimumFractionDigits:2})}
                      </TableCell>
                   ))}
                   {deductionItems.map(item => (
                      <TableCell key={item.id} className="border border-gray-300 p-1 text-right text-red-900 bg-red-100 z-40 min-w-[95px] w-[95px] text-[11px]">
                         {computeColTotal(item.id).toLocaleString(undefined, {minimumFractionDigits:2})}
                      </TableCell>
                   ))}
                   <TableCell className="border border-gray-300 p-1 text-right text-black bg-gray-300 sticky right-0 z-50 min-w-[100px] w-[100px] shadow-[-1px_0_0_0_#d1d5db] text-[11px]">
                      {computeNetTotal().toLocaleString(undefined, {minimumFractionDigits:2})}
                   </TableCell>
                 </TableRow>
              </TableFooter>

            </table>
          </div>
        </div>
      )}

      {/* Import Preview Dialog */}
      <Dialog open={importPreviewOpen} onOpenChange={setImportPreviewOpen}>
        <DialogContent className="sm:max-w-[500px]">
          <DialogHeader>
            <DialogTitle>ยืนยันการนำเข้าข้อมูล Excel</DialogTitle>
            <DialogDescription>ระบบตรวจพบความเปลี่ยนแปลงจากไฟล์ Excel ดังนี้</DialogDescription>
          </DialogHeader>
          <div className="py-4 space-y-4">
             <div className="flex justify-between items-center bg-blue-50 p-3 rounded-md border border-blue-100">
                <span className="font-semibold text-blue-900">พนักงานที่มีการอัปเดตตัวเลข:</span>
                <span className="text-xl font-bold text-blue-700">{importSummary.modifiedCount} รายการ</span>
             </div>
             
             {importSummary.errors.length > 0 && (
                <div className="bg-red-50 p-3 rounded-md border border-red-100 max-h-40 overflow-y-auto">
                   <div className="flex items-center gap-1 font-semibold text-red-900 mb-2">
                     <FileX2 className="w-4 h-4" /> พบข้อผิดพลาด {importSummary.errors.length} รายการ
                   </div>
                   <ul className="list-disc list-inside text-xs text-red-700 space-y-1">
                      {importSummary.errors.map((err, i) => <li key={i}>{err}</li>)}
                   </ul>
                   <p className="text-xs text-red-600 mt-2 italic">*รายการที่ผิดพลาดจะถูกข้ามไป ไม่ถูกนำเข้า</p>
                </div>
             )}
             
             <p className="text-sm text-gray-600">
               *ข้อมูลจะยังไม่ถูกบันทึกลงฐานข้อมูลจนกว่าคุณจะกดปุ่ม <b>"บันทึกทั้งหมด"</b> สีน้ำเงินบนหน้าเว็บอีกครั้ง
             </p>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setImportPreviewOpen(false)}>ยกเลิก</Button>
            <Button className="bg-[#1877f2] hover:bg-[#166fe5]" onClick={confirmImport}>
              ตกลง นำเข้าข้อมูล
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {viewingEmp && (
        <Dialog open={!!viewingEmp} onOpenChange={(open) => !open && setViewingEmp(null)}>
          <DialogContent className="max-w-[95vw] md:max-w-4xl lg:max-w-5xl xl:max-w-6xl max-h-[90vh] flex flex-col p-0 overflow-hidden">
            <DialogHeader className="p-4 border-b bg-gray-50 flex-shrink-0">
              <DialogTitle className="text-lg flex justify-between items-center">
                <span>รายละเอียดเงินเดือน: {viewingEmp.firstName} {viewingEmp.lastName}</span>
                {!isEditable && (
                  <span className="text-xs font-normal text-amber-700 bg-amber-50 border border-amber-200 px-2.5 py-0.5 rounded-full mr-6">
                    โหมดดูข้อมูลเท่านั้น (ไม่สามารถแก้ไขได้ในสถานะนี้)
                  </span>
                )}
              </DialogTitle>
              <DialogDescription>
                รหัส: {viewingEmp.employeeCode} | ตำแหน่ง: {getDisplayName(viewingEmp.position)} | ประเภท: {getDisplayName(viewingEmp.employeeType)}
              </DialogDescription>
            </DialogHeader>
            <div className="flex-1 overflow-y-auto p-4 bg-gray-50/50">
              <div className="grid grid-cols-2 gap-8 lg:gap-12">
                <div>
                  <h3 className="font-semibold text-green-700 mb-3 border-b border-green-200 pb-2">รายรับ (+)</h3>
                  <div className="space-y-2">
                    {incomeItems.map(item => (
                      <div key={item.id} className="flex items-center justify-between">
                        <Label className="text-sm text-gray-700 font-medium mr-4 leading-snug" title={item.name}>{item.name}</Label>
                        <Input 
                          type="number" 
                          readOnly={!isEditable}
                          className={`h-9 w-32 md:w-40 flex-shrink-0 text-right text-sm focus-visible:ring-green-500 ${!isEditable ? 'cursor-not-allowed bg-gray-100' : ''}`}
                          value={gridData[viewingEmp.employeeId]?.[item.id] || ''}
                          onChange={(e) => {
                            if (!isEditable) return;
                            setGridData(prev => ({...prev, [viewingEmp.employeeId]: {...(prev[viewingEmp.employeeId]||{}), [item.id]: e.target.value}}));
                            setModifiedRows(prev => new Set(prev).add(viewingEmp.employeeId));
                          }}
                        />
                      </div>
                    ))}
                  </div>
                </div>
                <div>
                  <h3 className="font-semibold text-red-700 mb-3 border-b border-red-200 pb-2">รายจ่ายและภาษี (-)</h3>
                  <div className="space-y-2">
                    {deductionItems.map(item => (
                      <div key={item.id} className="flex items-center justify-between">
                        <Label className="text-sm text-gray-700 font-medium mr-4 leading-snug" title={item.name}>{item.name}</Label>
                        <Input 
                          type="number" 
                          readOnly={!isEditable}
                          className={`h-9 w-32 md:w-40 flex-shrink-0 text-right text-sm focus-visible:ring-red-500 ${!isEditable ? 'cursor-not-allowed bg-gray-100' : ''}`}
                          value={gridData[viewingEmp.employeeId]?.[item.id] || ''}
                          onChange={(e) => {
                            if (!isEditable) return;
                            setGridData(prev => ({...prev, [viewingEmp.employeeId]: {...(prev[viewingEmp.employeeId]||{}), [item.id]: e.target.value}}));
                            setModifiedRows(prev => new Set(prev).add(viewingEmp.employeeId));
                          }}
                        />
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
            <div className="p-4 border-t bg-gray-100 flex-shrink-0">
              <div className="flex flex-col md:flex-row justify-between items-start md:items-center mb-4 text-sm gap-4">
                <div className="flex gap-6">
                  <div className="text-green-700">รวมรายรับ: <span className="font-bold">{incomeItems.reduce((sum, item) => sum + Number(gridData[viewingEmp.employeeId]?.[item.id] || 0), 0).toLocaleString(undefined, {minimumFractionDigits: 2})}</span></div>
                  <div className="text-red-700">รวมรายจ่าย: <span className="font-bold">{deductionItems.reduce((sum, item) => sum + Number(gridData[viewingEmp.employeeId]?.[item.id] || 0), 0).toLocaleString(undefined, {minimumFractionDigits: 2})}</span></div>
                </div>
                <div className="text-lg font-bold text-gray-900">
                  รับสุทธิ: {(
                    incomeItems.reduce((sum, item) => sum + Number(gridData[viewingEmp.employeeId]?.[item.id] || 0), 0) -
                    deductionItems.reduce((sum, item) => sum + Number(gridData[viewingEmp.employeeId]?.[item.id] || 0), 0)
                  ).toLocaleString(undefined, {minimumFractionDigits: 2})} บาท
                </div>
              </div>
              <div className="flex justify-end">
                <Button onClick={() => setViewingEmp(null)} className="bg-[#1877f2] hover:bg-[#166fe5]">เสร็จสิ้น</Button>
              </div>
            </div>
          </DialogContent>
        </Dialog>
      )}

      {/* Request Edit Dialog */}
      <Dialog open={requestEditOpen} onOpenChange={setRequestEditOpen}>
        <DialogContent className="sm:max-w-[480px]">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-amber-800">
              <AlertCircle className="w-5 h-5 text-amber-600" /> ร้องขอแก้ไขข้อมูลเงินเดือน
            </DialogTitle>
            <DialogDescription>
              รอบเงินเดือนที่ได้รับการอนุมัติแล้ว หากต้องการแก้ไขตัวเลข จะต้องระบุเหตุผลเพื่อส่งให้ผู้บริหารพิจารณาปลดล็อก
            </DialogDescription>
          </DialogHeader>
          <div className="py-3 space-y-2">
            <Label className="text-xs font-semibold text-gray-700">เหตุผลในการขอแก้ไข (ระบุรายละเอียด):</Label>
            <textarea
              rows={3}
              placeholder="เช่น มีการปรับเปลี่ยนชั่วโมง OT พนักงานแผนกทันตกรรม, คำนวณตกเบิกเพิ่มเติม..."
              className="w-full text-sm border rounded-md p-2.5 focus:outline-none focus:ring-1 focus:ring-amber-500 bg-gray-50"
              value={requestEditReason}
              onChange={(e) => setRequestEditReason(e.target.value)}
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setRequestEditOpen(false)} disabled={submittingEditRequest}>ยกเลิก</Button>
            <Button className="bg-amber-600 hover:bg-amber-700 text-white font-medium" onClick={handleRequestEdit} disabled={submittingEditRequest}>
              {submittingEditRequest ? "กำลังส่งคำขอ..." : "ส่งคำขอแก้ไข"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* History / Audit Log Modal */}
      <Dialog open={historyOpen} onOpenChange={setHistoryOpen}>
        <DialogContent className="max-w-2xl max-h-[85vh] flex flex-col p-0 overflow-hidden">
          <DialogHeader className="p-4 border-b bg-gray-50 flex-shrink-0">
            <DialogTitle className="flex items-center gap-2 text-gray-800">
              <History className="w-5 h-5 text-blue-600" /> ประวัติการทำรายการ (Audit Trail)
            </DialogTitle>
            <DialogDescription>
              {record && (
                <span>
                  รอบเงินเดือน ประจำเดือน {monthNames[record.month - 1]} {record.year + 543} (งวดที่ {record.round || 1}: {record.roundName || (record.round === 1 ? 'รอบปกติ' : `งวดที่ ${record.round || 1}`)})
                </span>
              )}
            </DialogDescription>
          </DialogHeader>

          <div className="flex-1 overflow-y-auto p-4 bg-gray-50/50">
            {loadingHistory ? (
              <div className="flex flex-col items-center justify-center py-16 text-gray-500 gap-2">
                <Clock className="w-6 h-6 animate-spin text-blue-600" />
                <span className="text-xs">กำลังโหลดประวัติ...</span>
              </div>
            ) : auditLogs.length === 0 ? (
              <div className="text-center py-16 text-gray-400 text-sm">
                ยังไม่มีประวัติการทำรายการสำหรับรอบนี้
              </div>
            ) : (
              <div className="relative pl-6 border-l-2 border-blue-200 space-y-6 my-2">
                {auditLogs.map((log: any, idx: number) => {
                  const getActionMeta = (action: string) => {
                    switch (action) {
                      case 'PROCESS_PAYROLL':
                        return { title: 'เริ่มประมวลผลรอบเงินเดือน', badge: 'bg-blue-100 text-blue-800 border-blue-200', dot: 'bg-blue-600' };
                      case 'EDIT_PAYROLL_TX':
                        return { title: 'แก้ไขตัวเลขเงินเดือน', badge: 'bg-yellow-100 text-yellow-800 border-yellow-200', dot: 'bg-yellow-500' };
                      case 'REQUEST_APPROVAL':
                        return { title: 'ส่งคำขออนุมัติ', badge: 'bg-amber-100 text-amber-900 border-amber-300', dot: 'bg-amber-600' };
                      case 'APPROVE_PAYROLL':
                        return { title: 'อนุมัติการจ่ายเงินเดือน', badge: 'bg-emerald-100 text-emerald-900 border-emerald-300', dot: 'bg-emerald-600' };
                      case 'REQUEST_EDIT_PAYROLL':
                        return { title: 'ร้องขอแก้ไขเงินเดือน', badge: 'bg-orange-100 text-orange-900 border-orange-300', dot: 'bg-orange-500' };
                      case 'GRANT_EDIT_PAYROLL':
                        return { title: 'อนุญาตให้แก้ไข (ปลดล็อก DRAFT)', badge: 'bg-indigo-100 text-indigo-900 border-indigo-300', dot: 'bg-indigo-600' };
                      case 'REJECT_EDIT_PAYROLL':
                        return { title: 'ปฏิเสธคำขอแก้ไข', badge: 'bg-rose-100 text-rose-900 border-rose-300', dot: 'bg-rose-600' };
                      case 'DELETE_PAYROLL_RECORD':
                        return { title: 'ลบรอบเงินเดือน', badge: 'bg-red-100 text-red-900 border-red-300', dot: 'bg-red-600' };
                      default:
                        return { title: action, badge: 'bg-gray-100 text-gray-800 border-gray-200', dot: 'bg-gray-400' };
                    }
                  };

                  const meta = getActionMeta(log.action);
                  const userName = log.user?.employee 
                    ? `${log.user.employee.firstName} ${log.user.employee.lastName}` 
                    : (log.user?.username || 'ระบบอัตโนมัติ');

                  const logDate = new Date(log.createdAt);
                  const thaiDateStr = logDate.toLocaleDateString('th-TH', { 
                    year: 'numeric', 
                    month: 'short', 
                    day: 'numeric',
                    hour: '2-digit',
                    minute: '2-digit',
                    second: '2-digit'
                  });

                  return (
                    <div key={log.id || idx} className="relative group">
                      {/* Timeline Dot */}
                      <div className={`absolute -left-[31px] top-1 w-3.5 h-3.5 rounded-full border-2 border-white ${meta.dot} shadow-sm`} />
                      
                      <div className="bg-white p-3 rounded-lg border shadow-xs hover:shadow-sm transition-shadow">
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 mb-1.5">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-semibold text-gray-900 text-sm">{meta.title}</span>
                            <span className={`text-[11px] px-2 py-0.5 rounded-full font-medium border ${meta.badge}`}>
                              {log.action}
                            </span>
                          </div>
                          <span className="text-[11px] text-gray-400 whitespace-nowrap">
                            {thaiDateStr}
                          </span>
                        </div>

                        {log.reason && (
                          <div className="text-xs text-gray-700 bg-gray-50 p-2 rounded border border-gray-100 my-1.5 font-normal leading-relaxed">
                            {log.reason}
                          </div>
                        )}

                        <div className="flex items-center gap-1.5 text-[11px] text-gray-500 mt-1">
                          <span className="font-medium text-gray-600">ผู้ทำรายการ:</span>
                          <span className="text-blue-600 font-semibold">{userName}</span>
                          {log.user?.employee?.employeeCode && (
                            <span className="text-gray-400">({log.user.employee.employeeCode})</span>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <DialogFooter className="p-3 border-t bg-gray-50 flex-shrink-0">
            <Button variant="outline" size="sm" onClick={() => setHistoryOpen(false)}>
              ปิดหน้าต่าง
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Headcount Movement Details Modal */}
      <Dialog open={headcountModalOpen} onOpenChange={setHeadcountModalOpen}>
        <DialogContent className="max-w-4xl w-full max-h-[88vh] flex flex-col">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base">
              {headcountModalTab === 'new_hires' ? (
                <>
                  <UserPlus className="w-5 h-5 text-emerald-600" />
                  <span>รายชื่อพนักงานเข้าใหม่ในรอบนี้ ({headcountSummary?.newHiresCount || 0} คน)</span>
                </>
              ) : (
                <>
                  <UserMinus className="w-5 h-5 text-rose-600" />
                  <span>รายชื่อพนักงานที่ลาออก/สิ้นสุดสัญญา ({headcountSummary?.resignedCount || 0} คน)</span>
                </>
              )}
            </DialogTitle>
            <DialogDescription className="text-xs">
              {headcountModalTab === 'new_hires' 
                ? 'พนักงานที่มีการคำนวณเงินเดือนในรอบนี้ แต่ไม่มีในรอบก่อนหน้า' 
                : 'พนักงานที่มีในรอบก่อนหน้า แต่ไม่มีการคำนวณเงินเดือนในรอบนี้ (พ้นสภาพ/ลาออก)'}
            </DialogDescription>
          </DialogHeader>

          <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-2 mb-2">
            <div className="flex gap-2">
              <Button 
                size="sm" 
                variant={headcountModalTab === 'new_hires' ? 'default' : 'outline'}
                className={`text-xs h-8 cursor-pointer ${headcountModalTab === 'new_hires' ? 'bg-emerald-600 hover:bg-emerald-700 text-white' : ''}`}
                onClick={() => setHeadcountModalTab('new_hires')}
              >
                <UserPlus className="w-3.5 h-3.5 mr-1.5" />
                พนักงานเข้าใหม่ ({headcountSummary?.newHiresCount || (headcountSummary?.newHires?.length ?? 0)})
              </Button>
              <Button 
                size="sm" 
                variant={headcountModalTab === 'resigned' ? 'default' : 'outline'}
                className={`text-xs h-8 cursor-pointer ${headcountModalTab === 'resigned' ? 'bg-rose-600 hover:bg-rose-700 text-white' : ''}`}
                onClick={() => setHeadcountModalTab('resigned')}
              >
                <UserMinus className="w-3.5 h-3.5 mr-1.5" />
                พนักงานลาออก ({headcountSummary?.resignedCount || (headcountSummary?.resigned?.length ?? 0)})
              </Button>
            </div>

            {headcountSummary?.previousRecord && (
              <span className="text-xs text-gray-500 bg-gray-50 border px-2.5 py-1 rounded-md">
                เปรียบเทียบกับงวด: <b>{monthNames[headcountSummary.previousRecord.month - 1]} {headcountSummary.previousRecord.year + 543}</b>
              </span>
            )}
          </div>

          <div className="flex-1 overflow-y-auto border rounded-lg">
            {headcountModalTab === 'new_hires' ? (
              (() => {
                const list = headcountSummary?.newHiresList || headcountSummary?.newHires || [];
                if (list.length === 0) {
                  return <div className="py-16 text-center text-gray-400 text-sm">ไม่มีข้อมูลพนักงานเข้าใหม่ในรอบนี้</div>;
                }
                return (
                  <Table className="text-xs">
                    <TableHeader>
                      <TableRow className="bg-gray-50">
                        <TableHead className="w-12 text-center font-bold">#</TableHead>
                        <TableHead className="w-28 font-bold">รหัสพนักงาน</TableHead>
                        <TableHead className="font-bold">ชื่อ - นามสกุล</TableHead>
                        <TableHead className="font-bold">ตำแหน่ง</TableHead>
                        <TableHead className="font-bold">กลุ่มงาน / สังกัด</TableHead>
                        <TableHead className="font-bold">ประเภทการจ้าง</TableHead>
                        <TableHead className="font-bold text-center">วันที่เริ่มงาน</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {list.map((emp: any, idx: number) => {
                        const fullName = emp.fullName || `${emp.firstName || ''} ${emp.lastName || ''}`.trim() || '-';
                        const posName = typeof emp.position === 'object' ? emp.position?.name : emp.position || '-';
                        const deptName = typeof emp.department === 'object' ? emp.department?.name : emp.department || '-';
                        const typeName = typeof emp.employeeType === 'object' ? emp.employeeType?.name : emp.employeeType || '-';

                        return (
                          <TableRow key={emp.id || idx} className="hover:bg-emerald-50/30">
                            <TableCell className="text-center text-gray-400">{idx + 1}</TableCell>
                            <TableCell className="font-mono font-bold text-gray-800">{emp.employeeCode || '-'}</TableCell>
                            <TableCell className="font-semibold text-gray-900">{fullName}</TableCell>
                            <TableCell className="text-gray-700">{posName}</TableCell>
                            <TableCell className="text-gray-600">{deptName}</TableCell>
                            <TableCell className="text-gray-600">
                              <Badge variant="outline" className="text-[10px] bg-white font-normal">
                                {typeName}
                              </Badge>
                            </TableCell>
                            <TableCell className="text-center text-emerald-700 font-medium whitespace-nowrap">
                              {emp.startDate ? new Date(emp.startDate).toLocaleDateString('th-TH', { year: 'numeric', month: 'short', day: 'numeric' }) : '-'}
                            </TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                );
              })()
            ) : (
              (() => {
                const list = headcountSummary?.resignedList || headcountSummary?.resigned || [];
                if (list.length === 0) {
                  return <div className="py-16 text-center text-gray-400 text-sm">ไม่มีข้อมูลพนักงานลาออกในรอบนี้</div>;
                }
                return (
                  <Table className="text-xs">
                    <TableHeader>
                      <TableRow className="bg-gray-50">
                        <TableHead className="w-12 text-center font-bold">#</TableHead>
                        <TableHead className="w-28 font-bold">รหัสพนักงาน</TableHead>
                        <TableHead className="font-bold">ชื่อ - นามสกุล</TableHead>
                        <TableHead className="font-bold">ตำแหน่ง</TableHead>
                        <TableHead className="font-bold">กลุ่มงาน / สังกัด</TableHead>
                        <TableHead className="font-bold">ประเภทการจ้าง</TableHead>
                        <TableHead className="font-bold text-center">วันที่ลาออก / สถานะ</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {list.map((emp: any, idx: number) => {
                        const fullName = emp.fullName || `${emp.firstName || ''} ${emp.lastName || ''}`.trim() || '-';
                        const posName = typeof emp.position === 'object' ? emp.position?.name : emp.position || '-';
                        const deptName = typeof emp.department === 'object' ? emp.department?.name : emp.department || '-';
                        const typeName = typeof emp.employeeType === 'object' ? emp.employeeType?.name : emp.employeeType || '-';

                        return (
                          <TableRow key={emp.id || idx} className="hover:bg-rose-50/30">
                            <TableCell className="text-center text-gray-400">{idx + 1}</TableCell>
                            <TableCell className="font-mono font-bold text-gray-800">{emp.employeeCode || '-'}</TableCell>
                            <TableCell className="font-semibold text-gray-900">{fullName}</TableCell>
                            <TableCell className="text-gray-700">{posName}</TableCell>
                            <TableCell className="text-gray-600">{deptName}</TableCell>
                            <TableCell className="text-gray-600">
                              <Badge variant="outline" className="text-[10px] bg-white font-normal">
                                {typeName}
                              </Badge>
                            </TableCell>
                            <TableCell className="text-center text-rose-700 font-medium whitespace-nowrap">
                              {emp.endDate ? new Date(emp.endDate).toLocaleDateString('th-TH', { year: 'numeric', month: 'short', day: 'numeric' }) : (emp.status === 'RESIGNED' ? 'ลาออก' : 'พ้นสภาพ')}
                            </TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                );
              })()
            )}
          </div>

          <DialogFooter className="p-3 border-t bg-gray-50 flex-shrink-0 flex items-center justify-between">
            <span className="text-xs text-gray-500">
              {headcountModalTab === 'new_hires' 
                ? `แสดงพนักงานเข้าใหม่ทั้งหมด ${(headcountSummary?.newHiresList || headcountSummary?.newHires || []).length} คน` 
                : `แสดงพนักงานลาออกทั้งหมด ${(headcountSummary?.resignedList || headcountSummary?.resigned || []).length} คน`}
            </span>
            <Button variant="outline" size="sm" onClick={() => setHeadcountModalOpen(false)}>
              ปิดหน้าต่าง
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
