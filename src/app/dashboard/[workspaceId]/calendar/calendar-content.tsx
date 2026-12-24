"use client";

import { useState, useEffect, useCallback, useMemo } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { AvatarComponent } from "@/components/ui/avatar";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  ChevronLeft,
  ChevronRight,
  Calendar as CalendarIcon,
  Plus,
  MoreHorizontal,
  Clock,
  Users,
  Trash2,
  Edit2,
  Eye,
  X,
  Loader2,
  Send,
  AlertCircle,
  FileText,
  ExternalLink,
  Video,
  Copy,
  Link2,
} from "lucide-react";
import {
  format,
  startOfMonth,
  endOfMonth,
  startOfWeek,
  endOfWeek,
  startOfDay,
  endOfDay,
  addDays,
  addMonths,
  subMonths,
  isSameDay,
  isSameMonth,
  isToday,
} from "date-fns";
import { cn, getPlatformIcon, getStatusColor } from "@/lib/utils";
import { useToast } from "@/hooks/use-toast";

interface Member {
  id: string;
  userId: string;
  role: string;
  department: string | null;
  availability: string;
  user: { id: string; name: string | null; email: string; image: string | null };
}

interface SocialAccount {
  id: string;
  platform: string;
  accountName: string;
}

interface CalendarEvent {
  id: string;
  title: string;
  description: string | null;
  startTime: string;
  endTime: string;
  category: string;
  color: string;
  isAllDay: boolean;
  meetingUrl?: string | null;
  creatorId: string;
  createdAt: string;
  updatedAt: string;
  creator: { id: string; name: string | null; email: string; image: string | null };
  attendees: Array<{
    id: string;
    userId: string;
    user: { id: string; name: string | null; email: string; image: string | null };
  }>;
}

interface CalendarPost {
  id: string;
  name: string | null;
  caption: string;
  platforms: string[];
  selectedAccounts: string[];
  status: string;
  scheduledAt: string | null;
  displayDate: string;
  creator: { id: string; name: string | null; email: string; image: string | null };
  reviewer: { id: string; name: string | null; email: string; image: string | null } | null;
}

interface CalendarContentProps {
  members: Member[];
  socialAccounts: SocialAccount[];
  userRole: string;
  currentUserId: string;
  canManageAllEvents: boolean;
  canCreatePost?: boolean;
  workspaceId: string;
}

const CATEGORIES = [
  { value: "MEETING", label: "Meeting", color: "#FF6B35" },
  { value: "TASK", label: "Task", color: "#3B82F6" },
  { value: "REMINDER", label: "Reminder", color: "#F59E0B" },
  { value: "DEADLINE", label: "Deadline", color: "#EF4444" },
  { value: "CALL", label: "Call", color: "#8B5CF6" },
  { value: "OTHER", label: "Other", color: "#6B7280" },
] as const;

type EventCategory = (typeof CATEGORIES)[number]["value"];

function getViewBounds(view: "month" | "week" | "day", currentDate: Date) {
  if (view === "month") {
    const first = startOfWeek(startOfMonth(currentDate), { weekStartsOn: 0 });
    const last = endOfWeek(endOfMonth(currentDate), { weekStartsOn: 0 });
    return { start: startOfDay(first), end: endOfDay(last) };
  }
  if (view === "week") {
    const first = startOfWeek(currentDate, { weekStartsOn: 0 });
    const last = endOfWeek(currentDate, { weekStartsOn: 0 });
    return { start: startOfDay(first), end: endOfDay(last) };
  }
  return { start: startOfDay(currentDate), end: endOfDay(currentDate) };
}

export function CalendarContent({
  members,
  socialAccounts,
  currentUserId,
  canManageAllEvents,
  canCreatePost = true,
  workspaceId,
}: CalendarContentProps) {
  const [currentDate, setCurrentDate] = useState(() => new Date());
  const [view, setView] = useState<"month" | "week" | "day">("month");
  const [filterCategory, setFilterCategory] = useState<string>("ALL");
  const [filterMemberId, setFilterMemberId] = useState<string>("ALL");
  const [rawEvents, setRawEvents] = useState<CalendarEvent[]>([]);
  const [rawPosts, setRawPosts] = useState<CalendarPost[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Assign Work / Event dialog state
  const [eventDialogOpen, setEventDialogOpen] = useState(false);
  const [editingEvent, setEditingEvent] = useState<CalendarEvent | null>(null);
  const [savingEvent, setSavingEvent] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [eventTitle, setEventTitle] = useState("");
  const [eventDescription, setEventDescription] = useState("");
  const [eventStartTime, setEventStartTime] = useState("");
  const [eventEndTime, setEventEndTime] = useState("");
  const [eventCategory, setEventCategory] = useState<EventCategory>("MEETING");
  const [eventColor, setEventColor] = useState("#FF6B35");
  const [eventIsAllDay, setEventIsAllDay] = useState(false);
  const [eventMeetingUrl, setEventMeetingUrl] = useState("");
  const [eventAttendees, setEventAttendees] = useState<string[]>([]);

  // Create New Post / Smart Scheduling dialog state
  const [postDialogOpen, setPostDialogOpen] = useState(false);
  const [savingPost, setSavingPost] = useState(false);
  const [postFormError, setPostFormError] = useState<string | null>(null);
  const [postName, setPostName] = useState("");
  const [postCaption, setPostCaption] = useState("");
  const [postScheduledAt, setPostScheduledAt] = useState("");
  const [postPlatforms, setPostPlatforms] = useState<string[]>([]);
  const [postAccounts, setPostAccounts] = useState<string[]>([]);
  const [postAssigneeId, setPostAssigneeId] = useState("NONE");
  const [postStatus, setPostStatus] = useState<"DRAFT" | "PENDING_APPROVAL">("DRAFT");

  // Details & delete confirmation dialogs
  const [eventDetailsOpen, setEventDetailsOpen] = useState(false);
  const [selectedEvent, setSelectedEvent] = useState<CalendarEvent | null>(null);
  const [selectedPost, setSelectedPost] = useState<CalendarPost | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<CalendarEvent | null>(null);
  const [deletingEvent, setDeletingEvent] = useState(false);

  const { toast } = useToast();

  const canModifyEvent = useCallback(
    (event: CalendarEvent) => canManageAllEvents || event.creatorId === currentUserId,
    [canManageAllEvents, currentUserId]
  );

  const loadCalendarData = useCallback(
    async (signal?: AbortSignal) => {
      const { start, end } = getViewBounds(view, currentDate);
      const eventParams = new URLSearchParams({
        view,
        start: start.toISOString(),
        end: end.toISOString(),
      });
      if (filterCategory && filterCategory !== "ALL") {
        eventParams.set("category", filterCategory);
      }
      if (filterMemberId && filterMemberId !== "ALL") {
        eventParams.set("memberId", filterMemberId);
      }

      const postParams = new URLSearchParams({
        view,
        start: start.toISOString(),
        end: end.toISOString(),
      });
      if (filterMemberId && filterMemberId !== "ALL") {
        postParams.set("memberId", filterMemberId);
      }

      const [eventsRes, postsRes] = await Promise.all([
        fetch(`/api/workspaces/${workspaceId}/events?${eventParams}`, { signal }),
        fetch(`/api/workspaces/${workspaceId}/calendar?${postParams}`, { signal }),
      ]);

      const eventsData = await eventsRes.json();
      if (!eventsRes.ok) {
        throw new Error(
          typeof eventsData?.error === "string" ? eventsData.error : "Failed to fetch events"
        );
      }

      const postsData = await postsRes.json();
      if (!postsRes.ok) {
        throw new Error(
          typeof postsData?.error === "string"
            ? postsData.error
            : "Failed to fetch scheduled posts"
        );
      }

      return {
        events: (eventsData.events || []) as CalendarEvent[],
        posts: (postsData.posts || []) as CalendarPost[],
      };
    },
    [currentDate, view, filterCategory, filterMemberId, workspaceId]
  );

  const fetchEvents = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const { events, posts } = await loadCalendarData();
      setRawEvents(events);
      setRawPosts(posts);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to load calendar";
      setLoadError(msg);
      toast({ title: "Error", description: msg, variant: "destructive" });
    } finally {
      setLoading(false);
    }
  }, [loadCalendarData, toast]);

  useEffect(() => {
    const controller = new AbortController();
    loadCalendarData(controller.signal)
      .then(({ events, posts }) => {
        setRawEvents(events);
        setRawPosts(posts);
        setLoadError(null);
      })
      .catch((err) => {
        if ((err as { name?: string })?.name === "AbortError") return;
        const msg = err instanceof Error ? err.message : "Failed to load calendar";
        setLoadError(msg);
        toast({ title: "Error", description: msg, variant: "destructive" });
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [loadCalendarData, toast]);

  const days = useMemo(() => {
    const { start, end } = getViewBounds(view, currentDate);
    const list: Date[] = [];
    let cursor = startOfDay(start);
    const limit = startOfDay(end);
    while (cursor <= limit) {
      list.push(cursor);
      cursor = addDays(cursor, 1);
    }
    return list;
  }, [view, currentDate]);

  const eventsByDate = useMemo(() => {
    const map: Record<string, CalendarEvent[]> = {};
    if (days.length === 0) return map;
    const minDay = startOfDay(days[0]);
    const maxDay = startOfDay(days[days.length - 1]);

    for (const event of rawEvents) {
      const evStart = startOfDay(new Date(event.startTime));
      const evEnd = startOfDay(new Date(event.endTime));
      let cursor = evStart < minDay ? minDay : evStart;
      const last = evEnd > maxDay ? maxDay : evEnd;
      while (cursor <= last) {
        const key = format(cursor, "yyyy-MM-dd");
        if (!map[key]) map[key] = [];
        map[key].push(event);
        cursor = addDays(cursor, 1);
      }
    }
    return map;
  }, [rawEvents, days]);

  const postsByDate = useMemo(() => {
    const map: Record<string, CalendarPost[]> = {};
    if (filterCategory !== "ALL") return map;
    for (const post of rawPosts) {
      const key = format(new Date(post.displayDate), "yyyy-MM-dd");
      if (!map[key]) map[key] = [];
      map[key].push(post);
    }
    return map;
  }, [rawPosts, filterCategory]);

  const resetEventForm = () => {
    setEventTitle("");
    setEventDescription("");
    setEventStartTime("");
    setEventEndTime("");
    setEventCategory("MEETING");
    setEventColor("#FF6B35");
    setEventIsAllDay(false);
    setEventMeetingUrl("");
    setEventAttendees([]);
    setEditingEvent(null);
    setFormError(null);
  };

  const resetPostForm = () => {
    setPostName("");
    setPostCaption("");
    setPostScheduledAt("");
    setPostPlatforms([]);
    setPostAccounts([]);
    setPostAssigneeId("NONE");
    setPostStatus("DRAFT");
    setPostFormError(null);
  };

  const handleNewEventClick = (date?: Date, defaultCategory: EventCategory = "MEETING") => {
    resetEventForm();
    const target = date || currentDate;
    const start = new Date(target);
    start.setHours(9, 0, 0, 0);
    const end = new Date(target);
    end.setHours(10, 0, 0, 0);
    setEventCategory(defaultCategory);
    setEventColor(getCategoryInfo(defaultCategory).color);
    setEventStartTime(format(start, "yyyy-MM-dd'T'HH:mm"));
    setEventEndTime(format(end, "yyyy-MM-dd'T'HH:mm"));
    setEventDialogOpen(true);
  };

  const handleNewPostClick = (date?: Date) => {
    resetPostForm();
    const target = date || currentDate;
    const slot = new Date(target);
    slot.setHours(10, 0, 0, 0);
    setPostScheduledAt(format(slot, "yyyy-MM-dd'T'HH:mm"));
    setPostDialogOpen(true);
  };

  const openEditEvent = (event: CalendarEvent) => {
    setEditingEvent(event);
    setFormError(null);
    setEventTitle(event.title);
    setEventDescription(event.description || "");
    setEventStartTime(format(new Date(event.startTime), "yyyy-MM-dd'T'HH:mm"));
    setEventEndTime(format(new Date(event.endTime), "yyyy-MM-dd'T'HH:mm"));
    setEventCategory(event.category as EventCategory);
    setEventColor(event.color);
    setEventIsAllDay(event.isAllDay);
    setEventMeetingUrl(event.meetingUrl || "");
    setEventAttendees(event.attendees.map((a) => a.userId));
    setEventDialogOpen(true);
  };

  const handleCopyMeetingLink = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      toast({ title: "Copied", description: "Meeting link copied to clipboard." });
    } catch {
      toast({
        title: "Copy failed",
        description: "Unable to access clipboard. Please copy the link manually.",
        variant: "destructive",
      });
    }
  };

  const openEventDetails = (event: CalendarEvent) => {
    setSelectedEvent(event);
    setEventDetailsOpen(true);
  };

  const validateAndBuildPayload = () => {
    const trimmedTitle = eventTitle.trim();
    if (!trimmedTitle) {
      return { error: "Title is required" };
    }
    if (!eventStartTime || !eventEndTime) {
      return { error: "Start and end date/time are required" };
    }
    const start = new Date(eventStartTime);
    const end = new Date(eventEndTime);
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
      return { error: "Please enter valid start and end dates" };
    }

    const normalizedStart = eventIsAllDay ? startOfDay(start) : start;
    const normalizedEnd = eventIsAllDay ? endOfDay(end) : end;
    if (eventIsAllDay ? normalizedEnd < normalizedStart : normalizedEnd <= normalizedStart) {
      return { error: "End date & time must be after start date & time" };
    }

    const cleanMeetingUrl = eventMeetingUrl.trim();
    if (cleanMeetingUrl) {
      try {
        const parsedUrl = new URL(cleanMeetingUrl);
        if (parsedUrl.protocol !== "https:" && parsedUrl.protocol !== "http:") {
          return { error: "Meeting link must start with https:// or http://" };
        }
      } catch {
        return { error: "Please enter a valid Google Meet or meeting URL (e.g. https://meet.google.com/abc-defg-hij)" };
      }
    }

    return {
      payload: {
        title: trimmedTitle,
        description: eventDescription.trim() || null,
        startTime: normalizedStart.toISOString(),
        endTime: normalizedEnd.toISOString(),
        category: eventCategory,
        color: eventColor,
        isAllDay: eventIsAllDay,
        meetingUrl: cleanMeetingUrl || null,
        attendeeIds: eventAttendees,
      },
    };
  };

  const handleSaveEvent = async () => {
    setFormError(null);
    const built = validateAndBuildPayload();
    if ("error" in built && built.error) {
      setFormError(built.error);
      toast({ title: "Validation error", description: built.error, variant: "destructive" });
      return;
    }
    if (!("payload" in built) || !built.payload) return;

    setSavingEvent(true);
    try {
      const isEdit = Boolean(editingEvent);
      const url = isEdit
        ? `/api/workspaces/${workspaceId}/events/${editingEvent!.id}`
        : `/api/workspaces/${workspaceId}/events`;
      const res = await fetch(url, {
        method: isEdit ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(built.payload),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(typeof data?.error === "string" ? data.error : "Failed to save work item");
      }

      toast({
        title: isEdit ? "Updated" : "Assigned & Scheduled",
        description: isEdit
          ? `"${data.title}" has been updated.`
          : `"${data.title}" has been added to the calendar.`,
      });
      setEventDialogOpen(false);
      resetEventForm();
      await fetchEvents();
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to save work item";
      setFormError(msg);
      toast({ title: "Error", description: msg, variant: "destructive" });
    } finally {
      setSavingEvent(false);
    }
  };

  const handleCreatePostTask = async () => {
    setPostFormError(null);
    if (!postName.trim() && !postCaption.trim()) {
      const msg = "Please enter a post title or caption";
      setPostFormError(msg);
      toast({ title: "Validation error", description: msg, variant: "destructive" });
      return;
    }
    if (postStatus === "PENDING_APPROVAL" && postPlatforms.length === 0) {
      const msg = "Please select at least one platform when submitting for review";
      setPostFormError(msg);
      toast({ title: "Validation error", description: msg, variant: "destructive" });
      return;
    }
    if (postScheduledAt && Number.isNaN(new Date(postScheduledAt).getTime())) {
      const msg = "Please enter a valid schedule date & time";
      setPostFormError(msg);
      toast({ title: "Validation error", description: msg, variant: "destructive" });
      return;
    }

    setSavingPost(true);
    try {
      const res = await fetch(`/api/workspaces/${workspaceId}/calendar`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: postName.trim() || null,
          caption: postCaption.trim(),
          scheduledAt: postScheduledAt ? new Date(postScheduledAt).toISOString() : null,
          platforms: postPlatforms,
          selectedAccounts: postAccounts,
          assigneeId: postAssigneeId !== "NONE" ? postAssigneeId : null,
          status: postStatus,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(typeof data?.error === "string" ? data.error : "Failed to create post");
      }

      toast({
        title: "Post created",
        description: `"${data.name || "Post"}" is now on your smart calendar.`,
      });
      setPostDialogOpen(false);
      resetPostForm();
      await fetchEvents();
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to create post";
      setPostFormError(msg);
      toast({ title: "Error", description: msg, variant: "destructive" });
    } finally {
      setSavingPost(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeletingEvent(true);
    try {
      const res = await fetch(`/api/workspaces/${workspaceId}/events/${deleteTarget.id}`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(typeof data?.error === "string" ? data.error : "Failed to delete event");
      }
      toast({ title: "Event deleted", description: `"${deleteTarget.title}" was removed.` });
      setDeleteTarget(null);
      setEventDetailsOpen(false);
      setSelectedEvent(null);
      await fetchEvents();
    } catch (err) {
      toast({
        title: "Error",
        description: err instanceof Error ? err.message : "Failed to delete event",
        variant: "destructive",
      });
    } finally {
      setDeletingEvent(false);
    }
  };

  const navigatePrevious = () => {
    if (view === "month") setCurrentDate((d) => subMonths(d, 1));
    else if (view === "week") setCurrentDate((d) => addDays(d, -7));
    else setCurrentDate((d) => addDays(d, -1));
  };

  const navigateNext = () => {
    if (view === "month") setCurrentDate((d) => addMonths(d, 1));
    else if (view === "week") setCurrentDate((d) => addDays(d, 7));
    else setCurrentDate((d) => addDays(d, 1));
  };

  const navigateToday = () => setCurrentDate(new Date());

  const getEventsForDay = (day: Date) => eventsByDate[format(day, "yyyy-MM-dd")] || [];
  const getPostsForDay = (day: Date) => postsByDate[format(day, "yyyy-MM-dd")] || [];

  const getCategoryInfo = (category: string) =>
    CATEGORIES.find((c) => c.value === category) || CATEGORIES[0];

  const formatEventTime = (event: CalendarEvent) => {
    if (event.isAllDay) return "All day";
    return `${format(new Date(event.startTime), "HH:mm")} - ${format(
      new Date(event.endTime),
      "HH:mm"
    )}`;
  };

  const viewTitle =
    view === "month"
      ? format(currentDate, "MMMM yyyy")
      : view === "week"
        ? `${format(startOfWeek(currentDate, { weekStartsOn: 0 }), "MMM d")} – ${format(
            endOfWeek(currentDate, { weekStartsOn: 0 }),
            "MMM d, yyyy"
          )}`
        : format(currentDate, "EEEE, MMM d, yyyy");

  return (
    <div className="space-y-6">
      {/* Header & Controls */}
      <div className="flex flex-col xl:flex-row xl:items-center xl:justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold">Calendar &amp; Smart Scheduling</h2>
          <p className="text-white/50">
            Coordinate team work, assign deadlines, and schedule posts — {viewTitle}
          </p>
        </div>

        <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2 sm:gap-3">
          <div className="flex items-center justify-between sm:justify-start gap-2">
            <div className="flex items-center gap-1.5">
              <Button variant="outline" size="sm" onClick={navigatePrevious} aria-label="Previous">
                <ChevronLeft className="h-4 w-4" />
              </Button>
              <Button variant="outline" size="sm" onClick={navigateToday} className="px-3">
                Today
              </Button>
              <Button variant="outline" size="sm" onClick={navigateNext} aria-label="Next">
                <ChevronRight className="h-4 w-4" />
              </Button>
            </div>

            <div className="flex items-center border border-border-glass rounded-lg overflow-hidden bg-surface">
              {(["month", "week", "day"] as const).map((v) => (
                <Button
                  key={v}
                  variant={view === v ? "default" : "ghost"}
                  size="sm"
                  onClick={() => setView(v)}
                  className="rounded-none border-0 hover:bg-white/10 px-2.5 sm:px-3"
                >
                  {v.charAt(0).toUpperCase() + v.slice(1)}
                </Button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2">
            <Select value={filterCategory} onValueChange={setFilterCategory}>
              <SelectTrigger className="w-full sm:w-[145px]" aria-label="Filter by category">
                <SelectValue placeholder="All Categories" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">All Items</SelectItem>
                {CATEGORIES.map((cat) => (
                  <SelectItem key={cat.value} value={cat.value}>
                    <span className="flex items-center gap-2">
                      <span
                        className="w-2.5 h-2.5 rounded-full"
                        style={{ backgroundColor: cat.color }}
                      />
                      {cat.label}
                    </span>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Select value={filterMemberId} onValueChange={setFilterMemberId}>
              <SelectTrigger className="w-full sm:w-[165px]" aria-label="Filter by team member">
                <SelectValue placeholder="All Team Members" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">All Team Members</SelectItem>
                {members.map((m) => (
                  <SelectItem key={m.user.id} value={m.user.id}>
                    {m.user.name || m.user.email}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {canCreatePost && (
              <Button variant="outline" size="sm" className="flex-1 sm:flex-initial" onClick={() => handleNewPostClick()}>
                <FileText className="mr-1.5 h-4 w-4" />
                <span>Create Post</span>
              </Button>
            )}
            <Button variant="outline" size="sm" className="flex-1 sm:flex-initial" onClick={() => handleNewEventClick(currentDate, "MEETING")}>
              <Video className="mr-1.5 h-4 w-4" />
              <span>Create Meeting</span>
            </Button>
            <Button size="sm" className="w-full sm:w-auto" onClick={() => handleNewEventClick(currentDate, "TASK")}>
              <Plus className="mr-1.5 h-4 w-4" />
              <span>Assign New Work</span>
            </Button>
          </div>
        </div>
      </div>

      {/* Loading / Error strip */}
      {loading && (
        <div className="flex items-center gap-2 text-sm text-white/60">
          <Loader2 className="h-4 w-4 animate-spin text-accent-orange" />
          Loading calendar items...
        </div>
      )}
      {loadError && !loading && (
        <div className="flex items-center justify-between gap-3 rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-2.5 text-sm text-red-300">
          <span className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4" />
            {loadError}
          </span>
          <Button variant="outline" size="sm" onClick={fetchEvents}>
            Retry
          </Button>
        </div>
      )}

      {/* MONTH VIEW */}
      {view === "month" && (
        <>
          {/* Mobile Phone Month Grid + Selected Day Agenda (fits 100% width) */}
          <div className="space-y-4 md:hidden">
            <div className="rounded-lg border border-border-glass overflow-hidden bg-surface">
              <div className="grid grid-cols-7 gap-px bg-white/10">
                {["S", "M", "T", "W", "T", "F", "S"].map((d, i) => (
                  <div
                    key={i}
                    className="bg-[#141414] text-center text-[11px] font-medium text-white/50 py-2"
                  >
                    {d}
                  </div>
                ))}
                {days.map((day) => {
                  const dayEvents = getEventsForDay(day);
                  const dayPosts = getPostsForDay(day);
                  const isCurrentMonth = isSameMonth(day, currentDate);
                  const isTodayDay = isToday(day);
                  const isSelected = isSameDay(day, currentDate);
                  const dots = [
                    ...dayEvents.slice(0, 3).map((e) => e.color),
                    ...(dayPosts.length > 0 ? ["#FF8A00"] : []),
                  ].slice(0, 3);

                  return (
                    <button
                      key={format(day, "yyyy-MM-dd")}
                      type="button"
                      onClick={() => setCurrentDate(day)}
                      className={cn(
                        "h-12 p-1 bg-surface flex flex-col items-center justify-between transition-colors",
                        !isCurrentMonth && "opacity-40",
                        isSelected && "bg-surface-elevated ring-2 ring-inset ring-accent-orange"
                      )}
                    >
                      <span
                        className={cn(
                          "inline-flex items-center justify-center h-6 w-6 text-xs rounded-full font-medium",
                          isTodayDay ? "bg-accent-orange text-black font-bold" : "text-white/90"
                        )}
                      >
                        {format(day, "d")}
                      </span>
                      <span className="flex items-center gap-0.5 h-1.5">
                        {dots.map((color, idx) => (
                          <span
                            key={idx}
                            className="h-1.5 w-1.5 rounded-full"
                            style={{ backgroundColor: color }}
                          />
                        ))}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Selected Day Agenda Card on Mobile */}
            <Card>
              <CardHeader className="pb-3 flex flex-row items-center justify-between gap-2">
                <CardTitle className="text-base">
                  {format(currentDate, "EEE, MMM d")}
                </CardTitle>
                <div className="flex items-center gap-1.5">
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-8 px-2 text-xs"
                    onClick={() => handleNewEventClick(currentDate, "MEETING")}
                  >
                    <Video className="h-3.5 w-3.5 mr-1" />
                    Meeting
                  </Button>
                  <Button
                    size="sm"
                    className="h-8 px-2 text-xs"
                    onClick={() => handleNewEventClick(currentDate, "TASK")}
                  >
                    <Plus className="h-3.5 w-3.5 mr-1" />
                    Work
                  </Button>
                </div>
              </CardHeader>
              <CardContent className="space-y-2">
                {getPostsForDay(currentDate).map((post) => (
                  <div
                    key={`m-post-${post.id}`}
                    onClick={() => setSelectedPost(post)}
                    className="p-3 rounded-lg bg-accent-orange/10 border border-accent-orange/30 text-sm cursor-pointer"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium truncate">
                        {post.name || post.caption || "Social Post"}
                      </span>
                      <Badge variant="outline" className={cn("text-[10px]", getStatusColor(post.status))}>
                        {post.status.replace(/_/g, " ")}
                      </Badge>
                    </div>
                  </div>
                ))}
                {getEventsForDay(currentDate).map((event) => (
                  <div
                    key={`m-ev-${event.id}`}
                    onClick={() => openEventDetails(event)}
                    className="p-3 rounded-lg bg-surface-elevated border border-border-glass text-sm cursor-pointer"
                    style={{ borderLeft: `3px solid ${event.color}` }}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium truncate flex items-center gap-1.5">
                        {event.meetingUrl && (
                          <Video className="h-3.5 w-3.5 text-accent-orange shrink-0" />
                        )}
                        <span className="truncate">{event.title}</span>
                      </span>
                      <span className="text-xs text-white/55 shrink-0">{formatEventTime(event)}</span>
                    </div>
                    {event.attendees.length > 0 && (
                      <p className="text-xs text-white/50 mt-1">
                        {event.attendees.length} assigned
                      </p>
                    )}
                  </div>
                ))}
                {getEventsForDay(currentDate).length === 0 && getPostsForDay(currentDate).length === 0 && (
                  <p className="text-xs text-white/45 py-3 text-center">
                    No meetings, work, or posts scheduled for this date.
                  </p>
                )}
              </CardContent>
            </Card>
          </div>

          {/* Desktop Full Month Grid */}
          <div className="hidden md:block overflow-x-auto rounded-lg border border-white/15">
            <div className="grid grid-cols-7 gap-px bg-white/10">
            {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((dayLabel) => (
              <div
                key={dayLabel}
                className="bg-[#141414] text-center text-xs sm:text-sm font-medium text-white/50 py-2.5"
              >
                {dayLabel}
              </div>
            ))}
            {days.map((day) => {
              const dayEvents = getEventsForDay(day);
              const dayPosts = getPostsForDay(day);
              const totalCount = dayEvents.length + dayPosts.length;
              const isCurrentMonth = isSameMonth(day, currentDate);
              const isTodayDay = isToday(day);
              return (
                <div
                  key={format(day, "yyyy-MM-dd")}
                  onClick={() => handleNewEventClick(day, "TASK")}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      handleNewEventClick(day, "TASK");
                    }
                  }}
                  aria-label={`Schedule on ${format(day, "MMMM d, yyyy")}`}
                  className={cn(
                    "min-h-[130px] p-2 bg-surface relative transition-colors hover:bg-surface-elevated cursor-pointer text-left",
                    !isCurrentMonth && "opacity-45",
                    isTodayDay && "ring-2 ring-inset ring-accent-orange bg-[#1a130c]"
                  )}
                >
                  <div className="flex items-center justify-between mb-1">
                    <span
                      className={cn(
                        "inline-flex items-center justify-center text-xs sm:text-sm font-medium",
                        isTodayDay
                          ? "h-6 w-6 rounded-full bg-accent-orange text-black font-semibold"
                          : "text-white/80"
                      )}
                    >
                      {format(day, "d")}
                    </span>
                    {totalCount > 0 && (
                      <span className="text-[10px] text-white/40">{totalCount}</span>
                    )}
                  </div>
                  <div className="space-y-1 max-h-[104px] overflow-y-auto">
                    {dayEvents.slice(0, 2).map((event) => (
                      <div
                        key={`ev-${event.id}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          openEventDetails(event);
                        }}
                        className="p-1.5 rounded text-xs cursor-pointer hover:bg-white/15 bg-white/10 border border-white/15 transition-colors"
                        style={{ borderLeft: `3px solid ${event.color}` }}
                      >
                        <p className="font-medium line-clamp-1 text-white flex items-center gap-1">
                          {event.meetingUrl && (
                            <Video className="h-3 w-3 text-accent-orange shrink-0" />
                          )}
                          <span className="truncate">{event.title}</span>
                        </p>
                        <div className="flex items-center justify-between gap-1 mt-0.5 text-[10px] text-white/55">
                          <span>{formatEventTime(event)}</span>
                          {event.attendees.length > 0 && (
                            <span className="flex items-center gap-0.5 text-white/70">
                              <Users className="h-2.5 w-2.5" />
                              {event.attendees.length}
                            </span>
                          )}
                        </div>
                      </div>
                    ))}
                    {dayPosts.slice(0, 2).map((post) => (
                      <div
                        key={`post-${post.id}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedPost(post);
                        }}
                        className="p-1.5 rounded text-xs cursor-pointer hover:bg-accent-orange/20 bg-accent-orange/10 border border-accent-orange/30 transition-colors"
                      >
                        <div className="flex items-center justify-between gap-1">
                          <p className="font-medium line-clamp-1 text-white">
                            {post.name || post.caption || "Social Post"}
                          </p>
                          <span className="text-[10px]">
                            {post.platforms.slice(0, 2).map((p) => getPlatformIcon(p)).join(" ")}
                          </span>
                        </div>
                        <p className="text-[10px] text-white/60 mt-0.5">
                          {post.status.replace(/_/g, " ")}
                          {post.scheduledAt ? ` • ${format(new Date(post.scheduledAt), "HH:mm")}` : ""}
                        </p>
                      </div>
                    ))}
                    {totalCount > 4 && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setCurrentDate(day);
                          setView("day");
                        }}
                        className="text-xs text-accent-orange hover:underline text-center pt-0.5 w-full"
                      >
                        +{totalCount - 4} more
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
          </div>
        </>
      )}

      {/* WEEK VIEW */}
      {view === "week" && (
        <div className="rounded-lg border border-white/15 overflow-hidden">
          <div className="grid grid-cols-1 md:grid-cols-7 gap-px bg-white/10">
            {days.map((day) => {
              const dayEvents = [...getEventsForDay(day)].sort(
                (a, b) => new Date(a.startTime).getTime() - new Date(b.startTime).getTime()
              );
              const dayPosts = getPostsForDay(day);
              const isTodayDay = isToday(day);
              return (
                <div
                  key={format(day, "yyyy-MM-dd")}
                  onClick={() => handleNewEventClick(day, "TASK")}
                  className={cn(
                    "min-h-[420px] p-2.5 bg-surface relative transition-colors cursor-pointer hover:bg-surface-elevated",
                    isTodayDay && "ring-2 ring-inset ring-accent-orange"
                  )}
                >
                  <div className="flex items-center justify-between mb-3 pb-2 border-b border-white/10">
                    <span
                      className={cn(
                        "text-sm font-medium",
                        isTodayDay ? "text-accent-orange font-semibold" : "text-white/80"
                      )}
                    >
                      {format(day, "EEE d MMM")}
                    </span>
                    <div className="flex items-center gap-1">
                      {canCreatePost && (
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-6 w-6"
                          title="Create New Post"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleNewPostClick(day);
                          }}
                        >
                          <FileText className="h-3.5 w-3.5" />
                        </Button>
                      )}
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-6 w-6"
                        title="Create Meeting"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleNewEventClick(day, "MEETING");
                        }}
                      >
                        <Video className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-6 w-6"
                        title="Assign New Work"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleNewEventClick(day, "TASK");
                        }}
                      >
                        <Plus className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </div>
                  <div className="space-y-2 max-h-[360px] overflow-y-auto">
                    {dayEvents.map((event) => (
                      <div
                        key={`ev-${event.id}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          openEventDetails(event);
                        }}
                        className="p-2 rounded cursor-pointer hover:bg-white/15 bg-white/10 border border-white/15"
                        style={{ borderLeft: `3px solid ${event.color}` }}
                      >
                        <Badge
                          variant="outline"
                          className="text-[10px] px-1.5 py-0 mb-1"
                          style={{ borderColor: event.color, color: event.color }}
                        >
                          {getCategoryInfo(event.category).label}
                        </Badge>
                        <p className="text-sm font-medium line-clamp-1">{event.title}</p>
                        <p className="text-xs text-white/55 mt-1 flex items-center gap-1">
                          <Clock className="h-3 w-3" />
                          {formatEventTime(event)}
                          {event.meetingUrl && (
                            <span className="inline-flex items-center gap-1 ml-2 text-accent-orange">
                              <Video className="h-3 w-3" />
                              Meet
                            </span>
                          )}
                        </p>
                      </div>
                    ))}
                    {dayPosts.map((post) => (
                      <div
                        key={`post-${post.id}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedPost(post);
                        }}
                        className="p-2 rounded cursor-pointer hover:bg-accent-orange/20 bg-accent-orange/10 border border-accent-orange/30"
                      >
                        <Badge variant="outline" className={cn("text-[10px] px-1.5 py-0 mb-1", getStatusColor(post.status))}>
                          {post.status.replace(/_/g, " ")}
                        </Badge>
                        <p className="text-sm font-medium line-clamp-1">
                          {post.name || post.caption || "Social Post"}
                        </p>
                        <p className="text-xs text-white/55 mt-1">
                          {post.platforms.map((p) => getPlatformIcon(p)).join(" ")}
                        </p>
                      </div>
                    ))}
                    {dayEvents.length === 0 && dayPosts.length === 0 && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleNewEventClick(day, "TASK");
                        }}
                        className="w-full py-6 text-center text-white/35 border border-dashed border-white/20 rounded hover:border-accent-orange hover:text-accent-orange transition-colors"
                      >
                        <Plus className="mx-auto h-5 w-5 mb-1" />
                        <span className="text-xs">Assign work</span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* DAY VIEW */}
      {view === "day" &&
        (() => {
          const sortedEvents = [...getEventsForDay(currentDate)].sort(
            (a, b) => new Date(a.startTime).getTime() - new Date(b.startTime).getTime()
          );
          const dayPosts = getPostsForDay(currentDate);
          return (
            <Card>
              <CardHeader className="flex flex-wrap flex-row items-center justify-between gap-4">
                <CardTitle className="flex items-center gap-2">
                  Schedule for {format(currentDate, "EEEE, MMMM d, yyyy")}
                  {isToday(currentDate) && (
                    <Badge className="bg-accent-orange text-black">Today</Badge>
                  )}
                </CardTitle>
                <div className="flex flex-wrap items-center gap-2">
                  {canCreatePost && (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => handleNewPostClick(currentDate)}
                    >
                      <FileText className="mr-2 h-4 w-4" />
                      Create New Post
                    </Button>
                  )}
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => handleNewEventClick(currentDate, "MEETING")}
                  >
                    <Video className="mr-2 h-4 w-4" />
                    Create Meeting
                  </Button>
                  <Button size="sm" onClick={() => handleNewEventClick(currentDate, "TASK")}>
                    <Plus className="mr-2 h-4 w-4" />
                    Assign Work
                  </Button>
                </div>
              </CardHeader>
              <CardContent className="space-y-4">
                {sortedEvents.length === 0 && dayPosts.length === 0 ? (
                  <div className="text-center py-10">
                    <CalendarIcon className="h-12 w-12 mx-auto text-white/20 mb-4" />
                    <p className="text-white/50">Nothing scheduled for this day</p>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {dayPosts.map((post) => (
                      <div
                        key={`post-${post.id}`}
                        onClick={() => setSelectedPost(post)}
                        className="p-4 rounded-lg border cursor-pointer hover:bg-accent-orange/15 transition-colors bg-accent-orange/[0.06] border-accent-orange/30"
                      >
                        <div className="flex items-center justify-between gap-3">
                          <div>
                            <div className="flex flex-wrap items-center gap-2 mb-1">
                              <Badge variant="outline" className={getStatusColor(post.status)}>
                                Post • {post.status.replace(/_/g, " ")}
                              </Badge>
                              {post.platforms.map((p) => (
                                <span key={p} className="text-xs text-white/70">
                                  {getPlatformIcon(p)} {p}
                                </span>
                              ))}
                            </div>
                            <p className="font-medium text-white">
                              {post.name || post.caption.slice(0, 80) || "Untitled Post"}
                            </p>
                            {post.name && post.caption && (
                              <p className="text-sm text-white/60 mt-1 line-clamp-2">
                                {post.caption}
                              </p>
                            )}
                          </div>
                          <Button variant="outline" size="sm" asChild onClick={(e) => e.stopPropagation()}>
                            <Link href={`/dashboard/${workspaceId}/content/${post.id}`}>
                              Open <ExternalLink className="ml-1.5 h-3.5 w-3.5" />
                            </Link>
                          </Button>
                        </div>
                      </div>
                    ))}
                    {sortedEvents.map((event) => {
                      const editable = canModifyEvent(event);
                      return (
                        <div
                          key={event.id}
                          onClick={() => openEventDetails(event)}
                          className="p-4 rounded-lg border cursor-pointer hover:bg-white/10 transition-colors bg-white/5 border-white/20"
                          style={{ borderLeft: `4px solid ${event.color}` }}
                        >
                          <div className="flex items-start justify-between gap-4">
                            <div className="flex-1">
                              <div className="flex items-center gap-2 mb-2">
                                <span
                                  className="w-3 h-3 rounded-full"
                                  style={{ backgroundColor: event.color }}
                                />
                                <Badge
                                  variant="outline"
                                  className="text-xs"
                                  style={{ borderColor: event.color, color: event.color }}
                                >
                                  {getCategoryInfo(event.category).label}
                                </Badge>
                                {event.isAllDay && (
                                  <Badge variant="secondary" className="text-xs">
                                    All Day
                                  </Badge>
                                )}
                              </div>
                              <p className="text-white font-medium">{event.title}</p>
                              {event.description && (
                                <p className="text-sm text-white/60 mt-1">{event.description}</p>
                              )}
                              <div className="flex flex-wrap items-center gap-3 mt-2">
                                <p className="text-sm text-white/50 flex items-center gap-1.5">
                                  <Clock className="h-4 w-4" />
                                  {formatEventTime(event)}
                                </p>
                                {event.meetingUrl && (
                                  <a
                                    href={event.meetingUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    onClick={(e) => e.stopPropagation()}
                                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-accent-orange/35 bg-accent-orange/15 text-xs font-medium text-accent-orange hover:bg-accent-orange/25 transition-colors"
                                  >
                                    <Video className="h-3.5 w-3.5" />
                                    Join Google Meet
                                    <ExternalLink className="h-3 w-3" />
                                  </a>
                                )}
                              </div>
                            </div>
                            <DropdownMenu>
                              <DropdownMenuTrigger asChild>
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  onClick={(e) => e.stopPropagation()}
                                  aria-label="Event options"
                                >
                                  <MoreHorizontal className="h-4 w-4" />
                                </Button>
                              </DropdownMenuTrigger>
                              <DropdownMenuContent align="end" onClick={(e) => e.stopPropagation()}>
                                <DropdownMenuItem onClick={() => openEventDetails(event)}>
                                  <Eye className="mr-2 h-4 w-4" />
                                  View Details
                                </DropdownMenuItem>
                                {editable && (
                                  <>
                                    <DropdownMenuItem onClick={() => openEditEvent(event)}>
                                      <Edit2 className="mr-2 h-4 w-4" />
                                      Edit
                                    </DropdownMenuItem>
                                    <DropdownMenuSeparator />
                                    <DropdownMenuItem
                                      onClick={() => setDeleteTarget(event)}
                                      className="text-red-400 focus:text-red-300"
                                    >
                                      <Trash2 className="mr-2 h-4 w-4" />
                                      Delete
                                    </DropdownMenuItem>
                                  </>
                                )}
                              </DropdownMenuContent>
                            </DropdownMenu>
                          </div>
                          {event.attendees.length > 0 && (
                            <div className="mt-3 flex flex-wrap gap-2">
                              {event.attendees.map((attendee) => (
                                <span
                                  key={attendee.userId}
                                  className="flex items-center gap-1.5 px-2 py-1 bg-white/10 rounded text-xs"
                                >
                                  <AvatarComponent
                                    src={attendee.user.image}
                                    name={attendee.user.name || attendee.user.email}
                                    className="h-4 w-4 text-[9px]"
                                  />
                                  {attendee.user.name || attendee.user.email}
                                </span>
                              ))}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </CardContent>
            </Card>
          );
        })()}

      {/* Assign New Work / Event Dialog */}
      <Dialog
        open={eventDialogOpen}
        onOpenChange={(open) => {
          setEventDialogOpen(open);
          if (!open) resetEventForm();
        }}
      >
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>
              {editingEvent
                ? "Edit Work / Meeting"
                : eventCategory === "MEETING" || eventCategory === "CALL"
                  ? "Create Meeting"
                  : "Assign New Work"}
            </DialogTitle>
            <DialogDescription>
              {editingEvent
                ? "Update details, schedule, and assigned team members."
                : eventCategory === "MEETING" || eventCategory === "CALL"
                  ? "Schedule a team meeting and invite workspace participants."
                  : "Schedule a task, deadline, or reminder and assign workspace team members."}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-2">
            {formError && (
              <div className="flex items-center gap-2 rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-2 text-sm text-red-300">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{formError}</span>
              </div>
            )}
            <div>
              <Label htmlFor="event-title">
                {eventCategory === "MEETING" || eventCategory === "CALL" ? "Meeting Title *" : "Title *"}
              </Label>
              <Input
                id="event-title"
                placeholder={
                  eventCategory === "MEETING" || eventCategory === "CALL"
                    ? "e.g. Weekly Content & Campaign Sync"
                    : "e.g. Finalize Q1 Campaign Assets"
                }
                value={eventTitle}
                onChange={(e) => setEventTitle(e.target.value)}
                maxLength={255}
                className="mt-1.5"
              />
            </div>
            <div>
              <Label htmlFor="event-description">Description / Instructions</Label>
              <Textarea
                id="event-description"
                placeholder="Add instructions, agenda, or deliverables..."
                value={eventDescription}
                onChange={(e) => setEventDescription(e.target.value)}
                className="min-h-[90px] mt-1.5"
                maxLength={5000}
              />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <Label htmlFor="event-start-time">Start Date &amp; Time *</Label>
                <Input
                  id="event-start-time"
                  type="datetime-local"
                  value={eventStartTime}
                  onChange={(e) => setEventStartTime(e.target.value)}
                  className="mt-1.5"
                />
              </div>
              <div>
                <Label htmlFor="event-end-time">End Date &amp; Time *</Label>
                <Input
                  id="event-end-time"
                  type="datetime-local"
                  value={eventEndTime}
                  min={eventStartTime || undefined}
                  onChange={(e) => setEventEndTime(e.target.value)}
                  className="mt-1.5"
                />
              </div>
            </div>
            <div className="flex items-center gap-4">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={eventIsAllDay}
                  onChange={(e) => setEventIsAllDay(e.target.checked)}
                  className="h-4 w-4 rounded border-white/30 text-accent-orange focus:ring-accent-orange"
                />
                <span className="text-sm">All day</span>
              </label>
            </div>
            <div>
              <Label htmlFor="event-category">Work Type / Category</Label>
              <Select
                value={eventCategory}
                onValueChange={(v) => {
                  const nextCat = v as EventCategory;
                  setEventCategory(nextCat);
                  if (!editingEvent) {
                    setEventColor(getCategoryInfo(nextCat).color);
                  }
                }}
              >
                <SelectTrigger id="event-category" className="mt-1.5">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {CATEGORIES.map((cat) => (
                    <SelectItem key={cat.value} value={cat.value}>
                      <span className="flex items-center gap-2">
                        <span
                          className="w-3 h-3 rounded-full"
                          style={{ backgroundColor: cat.color }}
                        />
                        {cat.label}
                      </span>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="rounded-xl border border-border-glass bg-surface-elevated p-3.5 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Label htmlFor="event-meeting-url" className="flex items-center gap-1.5 text-sm font-medium">
                  <Video className="h-4 w-4 text-accent-orange" />
                  Meeting Link (Google Meet)
                </Label>
                <a
                  href="https://meet.google.com/new"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-xs font-medium text-accent-orange hover:underline"
                >
                  <ExternalLink className="h-3 w-3" />
                  Create Google Meet link
                </a>
              </div>
              <div className="flex items-center gap-2">
                <div className="relative flex-1">
                  <Link2 className="h-4 w-4 text-white/40 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <Input
                    id="event-meeting-url"
                    type="url"
                    placeholder="https://meet.google.com/abc-defg-hij"
                    value={eventMeetingUrl}
                    onChange={(e) => setEventMeetingUrl(e.target.value)}
                    maxLength={500}
                    className="pl-9"
                  />
                </div>
                {eventMeetingUrl.trim() && (
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    title="Copy meeting link"
                    onClick={() => handleCopyMeetingLink(eventMeetingUrl.trim())}
                  >
                    <Copy className="h-4 w-4" />
                  </Button>
                )}
              </div>
              <p className="text-xs text-white/50">
                Paste a Google Meet link (or launch <em>meet.google.com/new</em> above) so assigned team members can join directly from the calendar.
              </p>
            </div>
            <div>
              <Label>Assign Team Members ({eventAttendees.length})</Label>
              <div className="mt-1.5">
                <div className="flex flex-wrap gap-2 max-h-48 overflow-y-auto border border-border-glass rounded-lg p-3 bg-surface-elevated">
                  {members.length === 0 ? (
                    <p className="text-sm text-white/50">No team members in this workspace yet.</p>
                  ) : (
                    members.map((m) => {
                      const uid = m.user.id;
                      const checked = eventAttendees.includes(uid);
                      return (
                        <label
                          key={m.id}
                          className={cn(
                            "flex items-center gap-2 px-3 py-2 rounded-lg border cursor-pointer transition-colors",
                            checked
                              ? "border-accent-orange/60 bg-accent-orange/15"
                              : "border-border-glass bg-surface hover:bg-secondary"
                          )}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(e) =>
                              e.target.checked
                                ? setEventAttendees((prev) =>
                                    prev.includes(uid) ? prev : [...prev, uid]
                                  )
                                : setEventAttendees((prev) => prev.filter((id) => id !== uid))
                            }
                            className="h-4 w-4 rounded border-white/30 text-accent-orange focus:ring-accent-orange"
                          />
                          <AvatarComponent
                            src={m.user.image}
                            name={m.user.name || m.user.email}
                            className="h-5 w-5 text-[10px]"
                          />
                          <span className="text-sm">
                            {m.user.name || m.user.email}
                            {m.department && (
                              <span className="ml-1 text-xs text-white/45">({m.department})</span>
                            )}
                          </span>
                        </label>
                      );
                    })
                  )}
                </div>
                {eventAttendees.length > 0 && (
                  <div className="flex flex-wrap gap-2 mt-2">
                    {eventAttendees.map((uid) => {
                      const member = members.find((m) => m.user.id === uid);
                      return member ? (
                        <span
                          key={uid}
                          className="flex items-center gap-1 px-2 py-1 bg-white/10 rounded text-xs"
                        >
                          {member.user.name || member.user.email}
                          <button
                            type="button"
                            aria-label={`Unassign ${member.user.name || member.user.email}`}
                            onClick={() =>
                              setEventAttendees((prev) => prev.filter((id) => id !== uid))
                            }
                            className="ml-1 text-white/50 hover:text-white"
                          >
                            <X className="h-3 w-3" />
                          </button>
                        </span>
                      ) : null;
                    })}
                  </div>
                )}
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => {
                setEventDialogOpen(false);
                resetEventForm();
              }}
            >
              Cancel
            </Button>
            <Button onClick={handleSaveEvent} disabled={savingEvent}>
              {savingEvent ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Saving...
                </>
              ) : (
                <>
                  <Send className="mr-2 h-4 w-4" />
                  {editingEvent
                    ? "Save Changes"
                    : eventCategory === "MEETING" || eventCategory === "CALL"
                      ? "Create Meeting"
                      : "Assign Work"}
                </>
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Create New Post / Smart Scheduling Dialog */}
      <Dialog
        open={postDialogOpen}
        onOpenChange={(open) => {
          setPostDialogOpen(open);
          if (!open) resetPostForm();
        }}
      >
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Create New Post</DialogTitle>
            <DialogDescription>
              Draft, assign, and smart-schedule a post directly on the team calendar.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-2">
            {postFormError && (
              <div className="flex items-center gap-2 rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-2 text-sm text-red-300">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{postFormError}</span>
              </div>
            )}
            <div>
              <Label htmlFor="cal-post-name">Post / Task Title</Label>
              <Input
                id="cal-post-name"
                placeholder="e.g. Product Teaser Thread"
                value={postName}
                onChange={(e) => setPostName(e.target.value)}
                maxLength={255}
                className="mt-1.5"
              />
            </div>
            <div>
              <Label htmlFor="cal-post-caption">Caption / Brief</Label>
              <Textarea
                id="cal-post-caption"
                placeholder="Write post copy or instructions..."
                value={postCaption}
                onChange={(e) => setPostCaption(e.target.value)}
                className="min-h-[100px] mt-1.5"
                maxLength={10000}
              />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <Label htmlFor="cal-post-scheduled">Target Date &amp; Time</Label>
                <Input
                  id="cal-post-scheduled"
                  type="datetime-local"
                  value={postScheduledAt}
                  onChange={(e) => setPostScheduledAt(e.target.value)}
                  className="mt-1.5"
                />
              </div>
              <div>
                <Label htmlFor="cal-post-assignee">Assign Teammate / Reviewer</Label>
                <Select value={postAssigneeId} onValueChange={setPostAssigneeId}>
                  <SelectTrigger id="cal-post-assignee" className="mt-1.5">
                    <SelectValue placeholder="Optional assignee" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="NONE">Unassigned</SelectItem>
                    {members.map((m) => (
                      <SelectItem key={m.user.id} value={m.user.id}>
                        {m.user.name || m.user.email} ({m.role.replace(/_/g, " ")})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div>
              <Label>Target Platforms</Label>
              <div className="flex flex-wrap gap-2 mt-1.5">
                {["INSTAGRAM", "FACEBOOK", "LINKEDIN", "X"].map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() =>
                      setPostPlatforms((prev) =>
                        prev.includes(p) ? prev.filter((item) => item !== p) : [...prev, p]
                      )
                    }
                    className={cn(
                      "px-3 py-1.5 rounded-lg text-sm font-medium transition-colors",
                      postPlatforms.includes(p)
                        ? "bg-accent-orange text-white"
                        : "bg-white/10 text-white/70 hover:bg-white/20"
                    )}
                  >
                    {getPlatformIcon(p)} {p}
                  </button>
                ))}
              </div>
            </div>
            {socialAccounts.length > 0 && (
              <div>
                <Label>Connected Accounts</Label>
                <div className="flex flex-wrap gap-2 mt-1.5">
                  {socialAccounts.map((acc) => (
                    <label
                      key={acc.id}
                      className="flex items-center gap-2 px-3 py-1.5 rounded-lg border border-white/15 cursor-pointer hover:bg-white/5 text-sm"
                    >
                      <input
                        type="checkbox"
                        checked={postAccounts.includes(acc.id)}
                        onChange={(e) =>
                          setPostAccounts((prev) =>
                            e.target.checked
                              ? [...prev, acc.id]
                              : prev.filter((id) => id !== acc.id)
                          )
                        }
                      />
                      <span>
                        {getPlatformIcon(acc.platform)} {acc.accountName}
                      </span>
                    </label>
                  ))}
                </div>
              </div>
            )}
            <div>
              <Label htmlFor="cal-post-status">Workflow Status</Label>
              <Select
                value={postStatus}
                onValueChange={(v) => setPostStatus(v as "DRAFT" | "PENDING_APPROVAL")}
              >
                <SelectTrigger id="cal-post-status" className="mt-1.5">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="DRAFT">Draft (Plan / Assign)</SelectItem>
                  <SelectItem value="PENDING_APPROVAL">Submit for Review</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => {
                setPostDialogOpen(false);
                resetPostForm();
              }}
            >
              Cancel
            </Button>
            <Button onClick={handleCreatePostTask} disabled={savingPost}>
              {savingPost ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Creating...
                </>
              ) : (
                <>
                  <FileText className="mr-2 h-4 w-4" />
                  Create Post
                </>
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Post Quick Details Dialog */}
      <Dialog
        open={Boolean(selectedPost)}
        onOpenChange={(open) => {
          if (!open) setSelectedPost(null);
        }}
      >
        <DialogContent className="max-w-lg">
          {selectedPost && (
            <>
              <DialogHeader>
                <DialogTitle>{selectedPost.name || "Scheduled Post"}</DialogTitle>
                <DialogDescription>
                  Status: {selectedPost.status.replace(/_/g, " ")}
                  {selectedPost.scheduledAt
                    ? ` • ${format(new Date(selectedPost.scheduledAt), "MMM d, yyyy 'at' HH:mm")}`
                    : ""}
                </DialogDescription>
              </DialogHeader>
              <div className="space-y-3 py-2 text-sm">
                {selectedPost.caption && (
                  <p className="text-white/80 whitespace-pre-wrap">{selectedPost.caption}</p>
                )}
                {selectedPost.platforms.length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {selectedPost.platforms.map((p) => (
                      <Badge key={p} variant="outline">
                        {getPlatformIcon(p)} {p}
                      </Badge>
                    ))}
                  </div>
                )}
                {selectedPost.reviewer && (
                  <p className="text-white/60">
                    Assigned to:{" "}
                    <span className="text-white">
                      {selectedPost.reviewer.name || selectedPost.reviewer.email}
                    </span>
                  </p>
                )}
              </div>
              <DialogFooter>
                <Button variant="outline" onClick={() => setSelectedPost(null)}>
                  Close
                </Button>
                <Button asChild>
                  <Link href={`/dashboard/${workspaceId}/content/${selectedPost.id}`}>
                    Open Full Post <ExternalLink className="ml-2 h-4 w-4" />
                  </Link>
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* Event Details Dialog */}
      <Dialog open={eventDetailsOpen} onOpenChange={setEventDetailsOpen}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          {selectedEvent && (
            <>
              <DialogHeader>
                <div className="flex items-start justify-between pr-6">
                  <div>
                    <DialogTitle className="flex items-center gap-2">
                      <span
                        className="w-4 h-4 rounded-full shrink-0"
                        style={{ backgroundColor: selectedEvent.color }}
                      />
                      {selectedEvent.title}
                    </DialogTitle>
                    <DialogDescription>
                      {getCategoryInfo(selectedEvent.category).label} •{" "}
                      {formatEventTime(selectedEvent)}
                    </DialogDescription>
                  </div>
                </div>
              </DialogHeader>
              <div className="space-y-4 py-4 border-t border-white/10">
                {selectedEvent.description && (
                  <div>
                    <Label className="text-sm font-medium text-white/50">Description</Label>
                    <p className="text-white/80 mt-1 whitespace-pre-wrap">
                      {selectedEvent.description}
                    </p>
                  </div>
                )}
                {selectedEvent.meetingUrl && (
                  <div className="rounded-xl border border-accent-orange/30 bg-accent-orange/10 p-3.5 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <Label className="text-xs font-semibold uppercase tracking-wider text-accent-orange flex items-center gap-1.5">
                        <Video className="h-4 w-4" />
                        Google Meet / Meeting Link
                      </Label>
                    </div>
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <a
                        href={selectedEvent.meetingUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-sm text-white underline underline-offset-2 truncate hover:text-accent-orange"
                      >
                        {selectedEvent.meetingUrl}
                      </a>
                      <div className="flex items-center gap-2 shrink-0">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => handleCopyMeetingLink(selectedEvent.meetingUrl!)}
                        >
                          <Copy className="mr-1.5 h-3.5 w-3.5" />
                          Copy Link
                        </Button>
                        <Button asChild size="sm">
                          <a
                            href={selectedEvent.meetingUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                          >
                            <Video className="mr-1.5 h-3.5 w-3.5" />
                            Join Meet
                            <ExternalLink className="ml-1.5 h-3 w-3" />
                          </a>
                        </Button>
                      </div>
                    </div>
                  </div>
                )}
                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <Label className="text-sm font-medium text-white/50">Start Time</Label>
                    <p className="text-white/80 mt-1 flex items-center gap-1.5">
                      <CalendarIcon className="h-4 w-4 text-white/50" />
                      {format(new Date(selectedEvent.startTime), "EEEE, MMMM d, yyyy 'at' HH:mm")}
                    </p>
                  </div>
                  <div>
                    <Label className="text-sm font-medium text-white/50">End Time</Label>
                    <p className="text-white/80 mt-1 flex items-center gap-1.5">
                      <CalendarIcon className="h-4 w-4 text-white/50" />
                      {format(new Date(selectedEvent.endTime), "EEEE, MMMM d, yyyy 'at' HH:mm")}
                    </p>
                  </div>
                </div>
                <div>
                  <Label className="text-sm font-medium text-white/50">
                    Assigned Team Members ({selectedEvent.attendees.length})
                  </Label>
                  {selectedEvent.attendees.length === 0 ? (
                    <p className="text-sm text-white/45 mt-1">No team members assigned.</p>
                  ) : (
                    <div className="flex flex-wrap gap-2 mt-2">
                      {selectedEvent.attendees.map((attendee) => (
                        <span
                          key={attendee.userId}
                          className="flex items-center gap-1.5 px-3 py-1 bg-white/10 rounded text-sm"
                        >
                          <AvatarComponent
                            src={attendee.user.image}
                            name={attendee.user.name || attendee.user.email}
                            className="h-5 w-5 text-[10px]"
                          />
                          {attendee.user.name || attendee.user.email}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              </div>
              <DialogFooter className="flex-wrap gap-2">
                {canModifyEvent(selectedEvent) && (
                  <Button
                    variant="destructive"
                    onClick={() => setDeleteTarget(selectedEvent)}
                    className="sm:mr-auto"
                  >
                    <Trash2 className="mr-2 h-4 w-4" />
                    Delete
                  </Button>
                )}
                <Button variant="outline" onClick={() => setEventDetailsOpen(false)}>
                  Close
                </Button>
                {canModifyEvent(selectedEvent) && (
                  <Button
                    onClick={() => {
                      const target = selectedEvent;
                      setEventDetailsOpen(false);
                      openEditEvent(target);
                    }}
                  >
                    <Edit2 className="mr-2 h-4 w-4" />
                    Edit
                  </Button>
                )}
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* Delete Confirmation Dialog */}
      <Dialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Delete Work / Event</DialogTitle>
            <DialogDescription>
              Are you sure you want to delete &ldquo;{deleteTarget?.title}&rdquo;? This action
              cannot be undone.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteTarget(null)} disabled={deletingEvent}>
              Cancel
            </Button>
            <Button variant="destructive" onClick={handleConfirmDelete} disabled={deletingEvent}>
              {deletingEvent ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Deleting...
                </>
              ) : (
                <>
                  <Trash2 className="mr-2 h-4 w-4" />
                  Delete
                </>
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
