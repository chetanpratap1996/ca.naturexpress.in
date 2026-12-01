"use client";

import React, { useState, useMemo, useEffect } from "react";
import {
  Calendar,
  AlertTriangle,
  Clock,
  CheckCircle2,
  Users,
  Search,
  Filter,
  RefreshCw,
  PhoneCall,
  ArrowRight,
  ShieldAlert,
  Sparkles,
  Layers,
  ChevronRight,
  Building2,
  FileCheck2,
  Check,
  Plus,
  Play,
  Square,
  Timer,
  X
} from "lucide-react";
import { ComplianceTask, ClientEntity, ComplianceCategory, TaskWorkType, WorkflowStatus } from "@/lib/types";
import { useClientContext } from "@/lib/context/ClientContext";
import { openWhatsAppPreset } from "@/lib/whatsapp";
import { toast } from "@/components/shared/ToastNotification";

interface TasksCommandCenterProps {
  tasks: ComplianceTask[];
  clients: ClientEntity[];
  onUpdateTask: (taskId: string, data: Partial<ComplianceTask>) => Promise<void>;
  onRefreshData?: () => Promise<void>;
  onNavigateTab?: (tab: string) => void;
}

export const TasksCommandCenter: React.FC<TasksCommandCenterProps> = ({
  tasks,
  clients,
  onUpdateTask,
  onRefreshData,
  onNavigateTab,
}) => {
  const { selectedClient, isFirmWideView } = useClientContext();
  const [searchQuery, setSearchQuery] = useState("");
  const [priorityFilter, setPriorityFilter] = useState<"ALL" | "CRITICAL" | "HIGH" | "DOCS_AWAITED">("ALL");
  const [reassignModalTask, setReassignModalTask] = useState<ComplianceTask | null>(null);
  const [selectedStaff, setSelectedStaff] = useState<string>("");
  const [isAutoAssigning, setIsAutoAssigning] = useState<boolean>(false);
  const [dynamicStaffList, setDynamicStaffList] = useState<{ name: string; tier: number; role: string }[]>([]);

  // Manual Task / Visit Modal
  const [showAddTaskModal, setShowAddTaskModal] = useState(false);
  const [isCreatingTask, setIsCreatingTask] = useState(false);
  const [newTaskForm, setNewTaskForm] = useState({
    entityId: selectedClient?.id || "",
    taskType: "MANUAL" as "MANUAL" | "STATUTORY",
    workType: "GOVT_VISIT" as TaskWorkType,
    category: "GST" as ComplianceCategory,
    title: "",
    period: "Current Period",
    dueDate: new Date().toISOString().split("T")[0],
    priority: "HIGH" as "CRITICAL" | "HIGH" | "MEDIUM" | "LOW",
    assignedTo: "",
    status: "IN_PREPARATION" as WorkflowStatus,
    minutesSpent: 0,
  });

  // Live Task Timer & Manual Time Log
  const [activeTimer, setActiveTimer] = useState<{ taskId: string; startedAt: number } | null>(() => {
    if (typeof window === "undefined") return null;
    try {
      const saved = localStorage.getItem("taxo_active_task_timer");
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });
  const [timerTick, setTimerTick] = useState<number>(Date.now());
  const [logTimeTask, setLogTimeTask] = useState<ComplianceTask | null>(null);
  const [logMinutesInput, setLogMinutesInput] = useState<number>(30);
  const [logNotesInput, setLogNotesInput] = useState<string>("");

  useEffect(() => {
    if (!activeTimer) return;
    const id = setInterval(() => setTimerTick(Date.now()), 1000);
    return () => clearInterval(id);
  }, [activeTimer]);

  useEffect(() => {
    if (selectedClient?.id && !newTaskForm.entityId) {
      setNewTaskForm((p) => ({ ...p, entityId: selectedClient.id }));
    }
  }, [selectedClient?.id]);

  // Load real staff list from API
  useEffect(() => {
    fetch("/api/staff", { credentials: "include" })
      .then(async (res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json();
      })
      .then((data) => {
        if (data.success && Array.isArray(data.staff)) {
          const active = data.staff
            .filter((s: any) => s.status === "ACTIVE")
            .map((s: any) => ({
              name: `${s.fullName} (${s.role === "MANAGING_PARTNER" ? "Partner" : s.role === "PAID_CHARTERED_ACCOUNTANT" ? "CA" : s.competencyTier >= 3 ? "Senior Associate" : "Associate"})`,
              tier: s.competencyTier || 2,
              role: s.role,
            }));
          if (active.length > 0) {
            setDynamicStaffList(active);
            setSelectedStaff(active[0].name);
          }
        }
      })
      .catch((err) => console.warn("Staff fetch error:", err));
  }, []);

  const activeStaff = dynamicStaffList;

  const formatMins = (totalMins?: number) => {
    const m = Math.max(0, Math.round(totalMins || 0));
    if (m === 0) return "0m";
    const h = Math.floor(m / 60);
    const rem = m % 60;
    return h > 0 ? `${h}h ${rem}m` : `${rem}m`;
  };

  const handleToggleTimer = async (task: ComplianceTask) => {
    if (activeTimer && activeTimer.taskId === task.id) {
      const elapsedMins = Math.max(1, Math.round((Date.now() - activeTimer.startedAt) / 60000));
      setActiveTimer(null);
      try {
        localStorage.removeItem("taxo_active_task_timer");
      } catch {}
      try {
        await onUpdateTask(task.id, { logMinutes: elapsedMins, timeNotes: "Live timer session" } as any);
        toast.success("Time Logged", `Recorded ${elapsedMins} min(s) for ${task.title}`);
      } catch {
        toast.error("Timer Error", "Could not save logged time.");
      }
    } else {
      const next = { taskId: task.id, startedAt: Date.now() };
      setActiveTimer(next);
      setTimerTick(Date.now());
      try {
        localStorage.setItem("taxo_active_task_timer", JSON.stringify(next));
      } catch {}
      toast.info("Timer Started", `Tracking time for ${task.title}`);
    }
  };

  const handleSaveManualTime = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!logTimeTask || logMinutesInput <= 0) return;
    try {
      await onUpdateTask(logTimeTask.id, {
        logMinutes: logMinutesInput,
        timeNotes: logNotesInput.trim() || "Manual time entry",
      } as any);
      toast.success("Time Logged", `Added ${logMinutesInput} mins to ${logTimeTask.title}`);
      setLogTimeTask(null);
      setLogNotesInput("");
    } catch {
      toast.error("Error", "Failed to log time.");
    }
  };

  const handleCreateManualTask = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetEntityId = newTaskForm.entityId || selectedClient?.id || clients[0]?.id;
    if (!targetEntityId || !newTaskForm.title.trim()) {
      toast.error("Missing Fields", "Please select a client and enter a task title.");
      return;
    }
    setIsCreatingTask(true);
    try {
      const res = await fetch("/api/tasks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          ...newTaskForm,
          entityId: targetEntityId,
          title: newTaskForm.title.trim(),
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || "Failed to create task");
      }
      toast.success("Task Added", `${newTaskForm.title.trim()} created & notification dispatched.`);
      setShowAddTaskModal(false);
      setNewTaskForm((p) => ({ ...p, title: "", minutesSpent: 0 }));
      if (onRefreshData) await onRefreshData();
    } catch (err: any) {
      toast.error("Task Creation Failed", err?.message || "Server error");
    } finally {
      setIsCreatingTask(false);
    }
  };

  const handleTriggerAutopilot = async () => {
    setIsAutoAssigning(true);
    try {
      const res = await fetch("/api/tasks/auto-assign", {
        method: "POST",
        credentials: "include",
      });
      const data = await res.json();
      if (res.ok && data.success) {
        toast.success(
          "Autopilot Workload Balanced",
          `Reassigned ${data.tasksReassigned} tasks across ${Object.keys(data.breakdownByStaff || {}).length} staff.`
        );
        if (onRefreshData) await onRefreshData();
      } else {
        toast.error("Auto-assign Failed", data.error || "Could not rebalance tasks.");
      }
    } catch {
      toast.error("Error", "Server error running autopilot rebalance.");
    } finally {
      setIsAutoAssigning(false);
    }
  };

  const scopedTasks = useMemo(() => {
    if (selectedClient && !isFirmWideView) {
      return tasks.filter((t) => t.entityId === selectedClient.id);
    }
    return tasks;
  }, [tasks, selectedClient, isFirmWideView]);

  // Critical tasks due in 72 hours
  const criticalTasks = useMemo(() => {
    return scopedTasks.filter((t) => t.priority === "CRITICAL" && t.status !== "FILED_AND_COMPLETED");
  }, [scopedTasks]);

  // Clients with missing documents
  const documentChaserList = useMemo(() => {
    return scopedTasks.filter((t) => (t.missingDocumentsCount || 0) > 0 && t.status !== "FILED_AND_COMPLETED");
  }, [scopedTasks]);

  // Staff Workload Breakdown
  const staffWorkload = useMemo(() => {
    const map = new Map<string, { total: number; critical: number; completed: number; tier: number }>();
    activeStaff.forEach((s) => map.set(s.name, { total: 0, critical: 0, completed: 0, tier: s.tier }));

    scopedTasks.forEach((t) => {
      const assigned = t.assignedTo || "Unassigned";
      // Match by full name or first name
      let matchedKey = Array.from(map.keys()).find((k) => k === assigned || k.includes(assigned.split(" ")[0]));
      if (!matchedKey) {
        matchedKey = assigned;
        map.set(matchedKey, { total: 0, critical: 0, completed: 0, tier: 2 });
      }

      const current = map.get(matchedKey)!;
      current.total += 1;
      if (t.priority === "CRITICAL" && t.status !== "FILED_AND_COMPLETED") {
        current.critical += 1;
      }
      if (t.status === "FILED_AND_COMPLETED") {
        current.completed += 1;
      }
      map.set(matchedKey, current);
    });

    return Array.from(map.entries()).map(([name, data]) => ({ name, ...data }));
  }, [scopedTasks, activeStaff]);

  // Filtered tasks
  const filteredTasks = useMemo(() => {
    return scopedTasks.filter((t) => {
      const matchesSearch =
        !searchQuery ||
        t.entityName.toLowerCase().includes(searchQuery.toLowerCase()) ||
        t.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
        (t.assignedTo && t.assignedTo.toLowerCase().includes(searchQuery.toLowerCase()));

      let matchesPriority = true;
      if (priorityFilter === "CRITICAL") {
        matchesPriority = t.priority === "CRITICAL" && t.status !== "FILED_AND_COMPLETED";
      } else if (priorityFilter === "HIGH") {
        matchesPriority = t.priority === "HIGH" && t.status !== "FILED_AND_COMPLETED";
      } else if (priorityFilter === "DOCS_AWAITED") {
        matchesPriority = (t.missingDocumentsCount || 0) > 0 && t.status !== "FILED_AND_COMPLETED";
      }

      return matchesSearch && matchesPriority;
    });
  }, [scopedTasks, searchQuery, priorityFilter]);

  const handleChaseWhatsApp = (task: ComplianceTask) => {
    const client = clients.find((c) => c.id === task.entityId);
    const phone = client?.primaryContact?.phone || "+91 98110 22345";
    
    openWhatsAppPreset(phone, "DOC_CHASE", {
      clientName: task.entityName,
      serviceName: task.title,
      period: task.period,
      deadline: task.dueDate,
      missingDocs: task.missingDocumentsList || ["Bank Statements", "Purchase Register Bills"],
    });
    toast.success("WhatsApp Chase Dispatched", `Sent missing documents alert to ${task.entityName}.`);
  };

  const handleConfirmReassign = async () => {
    if (!reassignModalTask) return;
    try {
      await onUpdateTask(reassignModalTask.id, {
        assignedTo: selectedStaff,
      });
      toast.success(
        "Task Reassigned",
        `Assigned ${reassignModalTask.title} (${reassignModalTask.entityName}) to ${selectedStaff}.`
      );
      setReassignModalTask(null);
      if (onRefreshData) onRefreshData();
    } catch (e) {
      toast.error("Error", "Could not reassign task.");
    }
  };

  return (
    <div className="space-y-4">
      {/* Top Banner & KPI Ribbon */}
      <div className="bg-white border border-slate-200 rounded-3xl p-4 sm:p-5 shadow-xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-3">
          <div>
            <div className="flex items-center gap-2">
              <span className="p-2 rounded-xl bg-red-50 text-btred-logo">
                <Calendar className="w-5 h-5" />
              </span>
              <div>
                <h1 className="text-base sm:text-lg font-black text-slate-900 leading-tight">
                  Daily Statutory Task Center
                </h1>
                <p className="text-xs text-slate-500 font-medium">
                  Statutory filing pipeline, article trainee allocation, and client document tracking.
                </p>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => setShowAddTaskModal(true)}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold bg-gradient-to-r from-red-600 to-btred-logo text-white shadow-xs hover:opacity-95 transition"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Task / Visit</span>
            </button>
            {onRefreshData && (
              <button
                onClick={() => onRefreshData()}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold bg-slate-100 hover:bg-slate-200 text-slate-700 transition"
                title="Sync Live Tasks"
              >
                <RefreshCw className="w-3.5 h-3.5 text-slate-600" />
                <span>Sync</span>
              </button>
            )}
          </div>
        </div>

        {/* 4 Task Metric Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3.5">
          <div 
            onClick={() => setPriorityFilter("CRITICAL")}
            className="bg-red-50 hover:bg-red-100/70 border border-red-200 p-3 rounded-2xl cursor-pointer transition"
          >
            <span className="text-[10px] uppercase font-bold text-red-700 block">Due in 72h / Overdue</span>
            <div className="mt-1 flex items-baseline gap-2">
              <span className="text-xl sm:text-2xl font-black text-btred-logo">{criticalTasks.length}</span>
              <span className="text-[10px] text-red-600 font-bold">Sec 47 &bull; 234F Risk</span>
            </div>
          </div>

          <div 
            onClick={() => setPriorityFilter("DOCS_AWAITED")}
            className="bg-amber-50 hover:bg-amber-100/70 border border-amber-200 p-3 rounded-2xl cursor-pointer transition"
          >
            <span className="text-[10px] uppercase font-bold text-amber-700 block">Client Documents Awaited</span>
            <div className="mt-1 flex items-baseline gap-2">
              <span className="text-xl sm:text-2xl font-black text-amber-800">{documentChaserList.length}</span>
              <span className="text-[10px] text-amber-600 font-bold">Needs Chase</span>
            </div>
          </div>

          <div 
            onClick={() => setPriorityFilter("ALL")}
            className="bg-slate-50 hover:bg-slate-100/80 border border-slate-200 p-3 rounded-2xl cursor-pointer transition"
          >
            <span className="text-[10px] uppercase font-bold text-slate-500 block">Total Active Tasks</span>
            <div className="mt-1 flex items-baseline gap-2">
              <span className="text-xl sm:text-2xl font-black text-slate-900">{tasks.length}</span>
              <span className="text-[10px] text-slate-500 font-bold">All Categories</span>
            </div>
          </div>

          <div 
            className="bg-emerald-50 hover:bg-emerald-100/70 border border-emerald-200 p-3 rounded-2xl cursor-pointer transition"
          >
            <span className="text-[10px] uppercase font-bold text-emerald-700 block">Filed &amp; Completed</span>
            <div className="mt-1 flex items-baseline gap-2">
              <span className="text-xl sm:text-2xl font-black text-emerald-800">
                {tasks.filter(t => t.status === "FILED_AND_COMPLETED").length}
              </span>
              <span className="text-[10px] text-emerald-600 font-bold font-mono">This Cycle</span>
            </div>
          </div>
        </div>
      </div>

      {/* Staff Workload Allocation Strip */}
      <div className="bg-white border border-slate-200 rounded-3xl p-4 shadow-xs space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Users className="w-4 h-4 text-slate-600" />
            <h3 className="font-black text-xs text-slate-900">Workload Allocation</h3>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={handleTriggerAutopilot}
              disabled={isAutoAssigning}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-[11px] font-bold shadow-xs transition disabled:opacity-50"
            >
              <Sparkles className={`w-3.5 h-3.5 text-emerald-400 ${isAutoAssigning ? "animate-spin" : ""}`} />
              {isAutoAssigning ? "Balancing..." : "Rebalance Workload"}
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
          {staffWorkload.map((staff) => (
            <div key={staff.name} className="bg-slate-50 border border-slate-200 rounded-2xl p-2.5 space-y-1">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-black text-slate-800 truncate" title={staff.name}>
                  {staff.name.split(" ")[0]}
                </span>
                <span className={`text-[10px] font-black px-1.5 py-0.5 rounded ${
                  staff.critical > 0 ? "bg-red-100 text-btred-logo animate-pulse" : "bg-slate-200 text-slate-700"
                }`}>
                  {staff.total} tasks
                </span>
              </div>
              <div className="flex items-center justify-between text-[10px] text-slate-500 font-medium">
                <span>Critical: <strong className={staff.critical > 0 ? "text-btred-logo" : ""}>{staff.critical}</strong></span>
                <span>Done: <strong className="text-emerald-700">{staff.completed}</strong></span>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Filter & Search Bar */}
      <div className="bg-white border border-slate-200 rounded-2xl p-3 shadow-xs flex flex-col md:flex-row items-center justify-between gap-2.5">
        <div className="relative w-full md:w-80">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search by Client, Task Title, Assigned Staff..."
            className="w-full bg-slate-50 border border-slate-200 rounded-xl pl-9 pr-3 py-1.5 text-xs text-slate-900 font-medium focus:outline-none focus:ring-2 focus:ring-red-500"
          />
        </div>

        <div className="flex items-center gap-2 w-full md:w-auto overflow-x-auto scrollbar-none">
          <div className="flex items-center bg-slate-100 p-1 rounded-xl text-xs font-bold text-slate-600 shrink-0">
            <button
              onClick={() => setPriorityFilter("ALL")}
              className={`px-2.5 py-1 rounded-lg transition ${
                priorityFilter === "ALL" ? "bg-white text-slate-900 shadow-xs" : "hover:text-slate-900"
              }`}
            >
              All Tasks
            </button>
            <button
              onClick={() => setPriorityFilter("CRITICAL")}
              className={`px-2.5 py-1 rounded-lg transition ${
                priorityFilter === "CRITICAL" ? "bg-white text-btred-logo shadow-xs font-black" : "hover:text-slate-900"
              }`}
            >
              Due in 72h
            </button>
            <button
              onClick={() => setPriorityFilter("DOCS_AWAITED")}
              className={`px-2.5 py-1 rounded-lg transition ${
                priorityFilter === "DOCS_AWAITED" ? "bg-white text-amber-700 shadow-xs font-black" : "hover:text-slate-900"
              }`}
            >
              Docs Awaited
            </button>
          </div>
        </div>
      </div>

      {/* Main Task Ledger Table */}
      <div className="bg-white border border-slate-200 rounded-3xl overflow-hidden shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs text-slate-700">
            <thead className="bg-slate-50/90 text-slate-500 font-bold uppercase text-[10px] tracking-wider border-b border-slate-200">
              <tr>
                <th className="px-4 py-3">Client Entity</th>
                <th className="px-4 py-3">Statutory Obligation</th>
                <th className="px-4 py-3">Due Date &amp; Priority</th>
                <th className="px-4 py-3">Assigned Staff</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-center">Fast Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 font-medium">
              {filteredTasks.length === 0 ? (
                <tr>
                  <td colSpan={6} className="text-center py-12 text-slate-500">
                    <CheckCircle2 className="w-8 h-8 text-emerald-500 mx-auto mb-2 opacity-60" />
                    <p className="font-bold text-sm text-slate-800">Zero pending tasks under this filter</p>
                  </td>
                </tr>
              ) : (
                filteredTasks.map((t) => {
                  const isFiled = t.status === "FILED_AND_COMPLETED";
                  const daysUntilDue = t.dueDate
                    ? Math.ceil((new Date(t.dueDate).getTime() - Date.now()) / (1000 * 60 * 60 * 24))
                    : 999;
                  const isOverdue = !isFiled && daysUntilDue < 0;
                  const isDueSoon72h = !isFiled && daysUntilDue >= 0 && daysUntilDue <= 3;
                  const isCritical = !isFiled && (isOverdue || isDueSoon72h || t.priority === "CRITICAL");
                  const hasMissingDocs = (t.missingDocumentsCount || 0) > 0;

                  return (
                    <tr key={t.id} className={`hover:bg-slate-50/80 transition ${isCritical ? "bg-red-50/20" : ""}`}>
                      {/* Col 1: Client Entity */}
                      <td className="px-4 py-3.5">
                        <span className="font-black text-slate-900 text-xs sm:text-[13px] block">
                          {t.entityName}
                        </span>
                        <span className="font-mono text-[10px] text-slate-500">
                          {t.pan || t.gstin || "Statutory Assessee"}
                        </span>
                      </td>

                      {/* Col 2: Obligation */}
                      <td className="px-4 py-3.5">
                        <div className="flex items-center gap-1.5">
                          <span className={`text-[9px] font-black uppercase px-1.5 py-0.5 rounded ${
                            t.category === "GST"
                              ? "bg-blue-100 text-blue-800"
                              : t.category === "INCOME_TAX"
                              ? "bg-amber-100 text-amber-800"
                              : "bg-purple-100 text-purple-800"
                          }`}>
                            {t.category}
                          </span>
                          <span className="font-bold text-slate-800 text-xs">{t.title}</span>
                          {t.taskType === "MANUAL" && (
                            <span className="text-[9px] font-bold uppercase px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200">
                              {(t.workType || "MANUAL").replace(/_/g, " ")}
                            </span>
                          )}
                        </div>
                        <span className="text-[10px] text-slate-400 font-mono mt-0.5 block">{t.period}</span>
                      </td>

                      {/* Col 3: Due Date */}
                      <td className="px-4 py-3.5">
                        <span className="font-mono font-bold text-slate-900 block">{t.dueDate}</span>
                        <span className={`text-[10px] font-bold ${
                          isFiled ? "text-emerald-600" : isCritical ? "text-btred-logo animate-pulse" : "text-slate-500"
                        }`}>
                          {isFiled ? "Completed" : isCritical ? "Critical / 72h" : "Normal"}
                        </span>
                      </td>

                      {/* Col 4: Assigned Staff */}
                      <td className="px-4 py-3.5">
                        <button
                          onClick={() => setReassignModalTask(t)}
                          className="text-left group flex items-center gap-1 hover:text-red-700 transition"
                          title="Click to reassign staff member"
                        >
                          <span className="font-bold text-slate-800 group-hover:underline block">
                            {t.assignedTo || "Kriti Jain (Article)"}
                          </span>
                          <span className="text-[10px] text-slate-400">✎</span>
                        </button>
                      </td>

                      {/* Col 5: Status */}
                      <td className="px-4 py-3.5">
                        {isFiled ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-black bg-emerald-100 text-emerald-800 border border-emerald-300">
                            <CheckCircle2 className="w-3 h-3 text-emerald-700" />
                            <span>FILED</span>
                          </span>
                        ) : isOverdue ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-black bg-red-100 text-btred-logo border border-red-300">
                            <AlertTriangle className="w-3 h-3 text-btred-logo" />
                            <span>OVERDUE ({Math.abs(daysUntilDue)}D)</span>
                          </span>
                        ) : isDueSoon72h ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-black bg-red-100 text-btred-logo border border-red-300 animate-pulse">
                            <AlertTriangle className="w-3 h-3 text-btred-logo" />
                            <span>DUE IN 72H</span>
                          </span>
                        ) : isCritical ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-black bg-amber-100 text-amber-900 border border-amber-300">
                            <AlertTriangle className="w-3 h-3 text-amber-700" />
                            <span>CRITICAL ({daysUntilDue}D)</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800 border border-amber-300">
                            <Clock className="w-3 h-3 text-amber-700" />
                            <span>{t.status.replace(/_/g, " ")}</span>
                          </span>
                        )}
                      </td>

                      {/* Col 6: Fast Action & Time Tracker */}
                      <td className="px-4 py-3.5 text-center">
                        <div className="flex items-center justify-center gap-1.5 flex-wrap">
                          <button
                            type="button"
                            onClick={() => handleToggleTimer(t)}
                            className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[10px] font-bold border transition ${
                              activeTimer?.taskId === t.id
                                ? "bg-red-600 text-white border-red-600 animate-pulse"
                                : "bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-200"
                            }`}
                            title={activeTimer?.taskId === t.id ? "Stop Timer & Save Time" : "Start Live Timer"}
                          >
                            {activeTimer?.taskId === t.id ? (
                              <>
                                <Square className="w-2.5 h-2.5 fill-current" />
                                <span>
                                  {Math.floor((timerTick - activeTimer.startedAt) / 60000)}m{" "}
                                  {String(Math.floor(((timerTick - activeTimer.startedAt) % 60000) / 1000)).padStart(2, "0")}s
                                </span>
                              </>
                            ) : (
                              <>
                                <Play className="w-2.5 h-2.5" />
                                <span>{formatMins(t.totalMinutesSpent)}</span>
                              </>
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setLogTimeTask(t);
                              setLogMinutesInput(30);
                              setLogNotesInput("");
                            }}
                            className="p-1 rounded-lg bg-slate-50 hover:bg-slate-100 text-slate-600 border border-slate-200"
                            title="Log Manual Time"
                          >
                            <Timer className="w-3 h-3" />
                          </button>
                          {isFiled ? (
                            <span className="text-[11px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-1 rounded-xl">
                              Done
                            </span>
                          ) : hasMissingDocs ? (
                            <button
                              onClick={() => handleChaseWhatsApp(t)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl text-xs font-bold bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 transition cursor-pointer"
                              title="Send WhatsApp document reminder to client"
                            >
                              <PhoneCall className="w-3.5 h-3.5 text-emerald-600" />
                              <span>WhatsApp</span>
                            </button>
                          ) : (
                            <button
                              onClick={() => {
                                onUpdateTask(t.id, { status: "FILED_AND_COMPLETED" });
                                toast.success("Task Filed", `${t.title} marked completed.`);
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl text-xs font-bold bg-slate-100 hover:bg-emerald-600 hover:text-white text-slate-700 transition cursor-pointer"
                              title="Mark Return / Task as Filed & Completed"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5 text-slate-500 hover:text-white" />
                              <span>Mark Filed</span>
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Staff Reassignment Modal */}
      {reassignModalTask && (
        <div className="fixed inset-0 z-50 overflow-hidden flex items-center justify-center p-4">
          <div 
            onClick={() => setReassignModalTask(null)}
            className="fixed inset-0 bg-slate-900/40 backdrop-blur-xs transition-opacity"
          />

          <div className="relative bg-white rounded-3xl shadow-2xl border border-slate-200 p-6 max-w-md w-full z-10 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="font-black text-sm text-slate-900">Reassign Task Responsibility</h3>
                <p className="text-[11px] text-slate-500">{reassignModalTask.entityName}</p>
              </div>
            </div>

            <div className="bg-slate-50 border border-slate-200 rounded-2xl p-3 text-xs space-y-1">
              <span className="text-slate-500">Task Obligation:</span>
              <strong className="text-slate-900 block font-sans">{reassignModalTask.title}</strong>
              <span className="text-[10px] text-slate-400 font-mono">Due Date: {reassignModalTask.dueDate}</span>
            </div>

            <div className="space-y-2">
              <label className="text-[10px] font-bold uppercase text-slate-600 block">
                Select Article Trainee / Staff
              </label>
              <div className="space-y-1.5 max-h-60 overflow-y-auto">
                {activeStaff.map((m) => (
                  <button
                    key={m.name}
                    onClick={() => setSelectedStaff(m.name)}
                    className={`w-full text-left px-3 py-2 rounded-xl text-xs font-bold transition flex items-center justify-between border ${
                      selectedStaff === m.name
                        ? "bg-slate-900 text-white border-slate-900"
                        : "bg-slate-50 text-slate-800 border-slate-200 hover:bg-slate-100"
                    }`}
                  >
                    <span>{m.name}</span>
                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-200/60 text-slate-700 font-mono">
                      Level {m.tier}
                    </span>
                    {selectedStaff === m.name && <Check className="w-3.5 h-3.5 text-emerald-400" />}
                  </button>
                ))}
              </div>
            </div>

            <div className="pt-2 flex justify-end gap-2">
              <button
                onClick={() => setReassignModalTask(null)}
                className="px-3 py-1.5 rounded-xl border border-slate-200 text-xs font-bold text-slate-700 hover:bg-slate-50 transition"
              >
                Cancel
              </button>
              <button
                onClick={handleConfirmReassign}
                className="px-4 py-1.5 rounded-xl text-xs font-black bg-gradient-to-r from-red-600 to-btred-logo text-white shadow-xs transition"
              >
                Confirm Reassignment
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Add Manual Task / Field Visit Modal */}
      {showAddTaskModal && (
        <div className="fixed inset-0 z-50 overflow-hidden flex items-center justify-center p-4">
          <div
            onClick={() => setShowAddTaskModal(false)}
            className="fixed inset-0 bg-slate-900/40 backdrop-blur-xs"
          />
          <form
            onSubmit={handleCreateManualTask}
            className="relative bg-white rounded-3xl shadow-2xl border border-slate-200 p-6 max-w-lg w-full z-10 space-y-4"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="font-black text-sm text-slate-900">Add Task / Govt Office Visit</h3>
                <p className="text-[11px] text-slate-500">CA or team can log visits, drafting, follow-ups, or statutory tasks</p>
              </div>
              <button type="button" onClick={() => setShowAddTaskModal(false)} className="text-slate-400 hover:text-slate-700">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="sm:col-span-2">
                <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">Client Entity</label>
                <select
                  value={newTaskForm.entityId || selectedClient?.id || clients[0]?.id || ""}
                  onChange={(e) => setNewTaskForm((p) => ({ ...p, entityId: e.target.value }))}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold"
                >
                  {clients.map((c) => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">Task Nature</label>
                <select
                  value={newTaskForm.workType}
                  onChange={(e) => {
                    const wt = e.target.value as TaskWorkType;
                    setNewTaskForm((p) => ({
                      ...p,
                      workType: wt,
                      taskType: wt === "STATUTORY_FILING" ? "STATUTORY" : "MANUAL",
                    }));
                  }}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold"
                >
                  <option value="GOVT_VISIT">Govt Office / Dept Visit</option>
                  <option value="CLIENT_VISIT">Client Site Visit</option>
                  <option value="DRAFTING_NOTICE">Notice / Reply Drafting</option>
                  <option value="FOLLOW_UP">Client / Bank Follow-up</option>
                  <option value="STATUTORY_FILING">Statutory Filing</option>
                  <option value="OTHER">Other Manual Work</option>
                </select>
              </div>

              <div>
                <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">Department / Category</label>
                <select
                  value={newTaskForm.category}
                  onChange={(e) => setNewTaskForm((p) => ({ ...p, category: e.target.value as ComplianceCategory }))}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold"
                >
                  <option value="GST">GST</option>
                  <option value="INCOME_TAX">Income Tax</option>
                  <option value="TAX_AUDIT">Tax Audit</option>
                  <option value="TDS">TDS</option>
                  <option value="ROC_MCA">ROC / MCA</option>
                  <option value="TRANSFER_PRICING">Transfer Pricing</option>
                </select>
              </div>

              <div className="sm:col-span-2">
                <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">Task Title</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. GST Ward Office Visit for Registration Physical Verification"
                  value={newTaskForm.title}
                  onChange={(e) => setNewTaskForm((p) => ({ ...p, title: e.target.value }))}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
                />
              </div>

              <div>
                <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">Assign To Staff</label>
                <select
                  value={newTaskForm.assignedTo}
                  onChange={(e) => setNewTaskForm((p) => ({ ...p, assignedTo: e.target.value }))}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
                >
                  <option value="">Auto / Self</option>
                  {activeStaff.map((s) => (
                    <option key={s.name} value={s.name}>{s.name}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">Status</label>
                <select
                  value={newTaskForm.status}
                  onChange={(e) => setNewTaskForm((p) => ({ ...p, status: e.target.value as WorkflowStatus }))}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
                >
                  <option value="IN_PREPARATION">In Progress</option>
                  <option value="DOCUMENTS_AWAITED">Pending / Docs Awaited</option>
                  <option value="MANAGER_REVIEW">Ready for CA Review</option>
                  <option value="FILED_AND_COMPLETED">Completed</option>
                </select>
              </div>

              <div>
                <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">Due Date</label>
                <input
                  type="date"
                  value={newTaskForm.dueDate}
                  onChange={(e) => setNewTaskForm((p) => ({ ...p, dueDate: e.target.value }))}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
                />
              </div>

              <div>
                <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">Time Spent (Minutes, optional)</label>
                <input
                  type="number"
                  min={0}
                  value={newTaskForm.minutesSpent || ""}
                  onChange={(e) => setNewTaskForm((p) => ({ ...p, minutesSpent: Math.max(0, Number(e.target.value) || 0) }))}
                  placeholder="e.g. 90"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-mono"
                />
              </div>
            </div>

            <div className="pt-2 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowAddTaskModal(false)}
                className="px-3 py-1.5 rounded-xl border border-slate-200 text-xs font-bold text-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isCreatingTask}
                className="px-4 py-1.5 rounded-xl text-xs font-black bg-gradient-to-r from-red-600 to-btred-logo text-white shadow-xs disabled:opacity-50"
              >
                {isCreatingTask ? "Saving..." : "Save & Notify"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Manual Time Log Modal */}
      {logTimeTask && (
        <div className="fixed inset-0 z-50 overflow-hidden flex items-center justify-center p-4">
          <div onClick={() => setLogTimeTask(null)} className="fixed inset-0 bg-slate-900/40 backdrop-blur-xs" />
          <form
            onSubmit={handleSaveManualTime}
            className="relative bg-white rounded-3xl shadow-2xl border border-slate-200 p-6 max-w-sm w-full z-10 space-y-4"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="font-black text-sm text-slate-900">Log Time Spent</h3>
                <p className="text-[11px] text-slate-500 truncate max-w-[240px]">{logTimeTask.title}</p>
              </div>
              <button type="button" onClick={() => setLogTimeTask(null)} className="text-slate-400 hover:text-slate-700">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div className="bg-slate-50 rounded-xl p-2.5 flex justify-between">
                <span className="text-slate-500">Total Logged So Far:</span>
                <span className="font-mono font-bold text-slate-900">{formatMins(logTimeTask.totalMinutesSpent)}</span>
              </div>
              <div>
                <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">Add Minutes</label>
                <input
                  type="number"
                  min={1}
                  required
                  value={logMinutesInput}
                  onChange={(e) => setLogMinutesInput(Math.max(1, Number(e.target.value) || 1))}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-mono"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">Work Notes (optional)</label>
                <input
                  type="text"
                  placeholder="e.g. Visited GST officer, submitted reply"
                  value={logNotesInput}
                  onChange={(e) => setLogNotesInput(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
                />
              </div>
            </div>

            <div className="pt-1 flex justify-end gap-2">
              <button type="button" onClick={() => setLogTimeTask(null)} className="px-3 py-1.5 rounded-xl border border-slate-200 text-xs font-bold">
                Cancel
              </button>
              <button type="submit" className="px-4 py-1.5 rounded-xl text-xs font-black bg-slate-900 text-white">
                Save Time
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
