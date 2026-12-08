"use client";

import { useConfirmDialog } from "@/app/_components/confirm-dialog";
import { CloseIcon } from "@/app/_components/icons";
import { ModalDialog } from "@/app/_components/modal-dialog";
import { type EmploymentStatus, employmentToday } from "@/lib/employment-rules";
import Image from "next/image";
import Link from "next/link";
import QRCode from "qrcode";
import { Fragment, useEffect, useState } from "react";

type TeamMember = {
  userId: string;
  name: string;
  email: string;
  username: string;
  staffCode: string | null;
  accountType: "super_admin" | "user";
  canAccessClock: boolean;
  canAccessBackoffice: boolean;
  canManageAccess: boolean;
  outletId: string;
  outletName: string;
  canReset: boolean;
  profilePhotoUrl: string | null;
  employmentStatus: EmploymentStatus;
  leaveEndsOn: string | null;
  lastClockInAt: string | null;
  clockInStale: boolean;
};

type TeamPerson = {
  userId: string;
  name: string;
  email: string;
  staffCode: string | null;
  profilePhotoUrl: string | null;
  assignments: TeamMember[];
  canAccessClock: boolean;
  canAccessBackoffice: boolean;
  canManageAccess: boolean;
  canReset: boolean;
  pendingDevice: StaffDevice | undefined;
  activeDevices: StaffDevice[];
  employmentStatus: EmploymentStatus;
  leaveEndsOn: string | null;
  lastClockInAt: string | null;
  clockInStale: boolean;
};

type PendingRegistration = {
  id: string;
  name: string;
  username: string;
  email: string;
  requestedAt: string;
  outletId: string | null;
  outletName: string | null;
  photoUrl: string;
};

type RegistrationLinkOutlet = {
  outletId: string;
  outletName: string;
  link: { id: string; url: string; createdAt: string } | null;
};

type TeamOutlet = {
  id: string;
  name: string;
  address: string;
  latitude: number;
  longitude: number;
  radiusMeters: number;
  timezone: string;
};

type StaffDevice = {
  id: string;
  userId: string;
  status: "pending" | "active";
  deviceName: string | null;
  createdAt: string;
  approvedAt: string | null;
};

type TeamData = {
  isSuperAdmin: boolean;
  outlets: TeamOutlet[];
  members: TeamMember[];
  staffDevices: StaffDevice[];
};

async function loadTeamData(outletId?: string) {
  const query = outletId ? `?outletId=${encodeURIComponent(outletId)}` : "";
  const response = await fetch(`/api/team${query}`, { cache: "no-store" });
  const body = await response.json();
  if (!response.ok) throw new Error(body.error ?? "Could not load team data.");
  return body as TeamData;
}

async function loadRegistrations() {
  const response = await fetch("/api/registrations", { cache: "no-store" });
  const body = await response.json();
  if (!response.ok)
    throw new Error(body.error ?? "Could not load registrations.");
  return body.requests as PendingRegistration[];
}

async function loadRegistrationLinks() {
  const response = await fetch("/api/registration-links", {
    cache: "no-store",
  });
  const body = await response.json();
  if (!response.ok)
    throw new Error(body.error ?? "Could not load registration links.");
  return body.outlets as RegistrationLinkOutlet[];
}

function RegistrationQr({ url, label }: { url: string; label: string }) {
  const [src, setSrc] = useState("");

  useEffect(() => {
    let active = true;
    QRCode.toDataURL(url, { margin: 1, width: 240 })
      .then((dataUrl) => {
        if (active) setSrc(dataUrl);
      })
      .catch(() => {
        if (active) setSrc("");
      });
    return () => {
      active = false;
    };
  }, [url]);

  if (!src) {
    return (
      <span className="registration-qr-placeholder" aria-hidden="true">
        QR
      </span>
    );
  }

  return (
    <Image
      className="registration-qr"
      src={src}
      alt={`QR code for ${label}`}
      width={240}
      height={240}
      unoptimized
    />
  );
}

function formatExpiry(value: string) {
  return new Intl.DateTimeFormat("en-SG", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}

function initials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const first = parts[0]?.charAt(0) ?? "";
  const last =
    parts.length > 1 ? (parts[parts.length - 1]?.charAt(0) ?? "") : "";
  return `${first}${last}`.toUpperCase() || "?";
}

function TeamAvatar({
  name,
  photoUrl,
}: {
  name: string;
  photoUrl: string | null;
}) {
  return photoUrl ? (
    <Image
      className="team-avatar team-avatar-photo"
      src={photoUrl}
      alt=""
      width={36}
      height={36}
      unoptimized
    />
  ) : (
    <span className="team-avatar" aria-hidden="true">
      {initials(name)}
    </span>
  );
}

function TeamCardMenuButton({
  name,
  onOpen,
}: {
  name: string;
  onOpen: () => void;
}) {
  return (
    <button
      className="btn btn-ghost btn-icon team-card-menu"
      type="button"
      aria-label={`Actions for ${name}`}
      aria-haspopup="dialog"
      onClick={onOpen}
    >
      <svg
        aria-hidden="true"
        viewBox="0 0 24 24"
        width="20"
        height="20"
        fill="currentColor"
      >
        <circle cx="12" cy="5" r="2" />
        <circle cx="12" cy="12" r="2" />
        <circle cx="12" cy="19" r="2" />
      </svg>
    </button>
  );
}

const employmentOptions: {
  value: EmploymentStatus;
  label: string;
  help: string;
}[] = [
  {
    value: "active",
    label: "Active",
    help: "Full access to clock and backoffice.",
  },
  {
    value: "on_leave",
    label: "On leave",
    help: "Access is paused through the last day of leave, then returns automatically.",
  },
  {
    value: "inactive",
    label: "Inactive",
    help: "Clock and backoffice access is removed. Records are kept and they can be reactivated.",
  },
];

function TeamStatusNote({ person }: { person: TeamPerson }) {
  if (person.employmentStatus === "inactive")
    return <small className="team-status-note is-danger">Inactive</small>;
  if (person.employmentStatus === "on_leave" && person.leaveEndsOn)
    return (
      <small className="team-status-note is-warning">
        On leave until {formatExpiry(person.leaveEndsOn)}
      </small>
    );
  if (person.clockInStale)
    return (
      <small className="team-status-note is-warning">
        {person.lastClockInAt
          ? `No clock-in since ${formatExpiry(person.lastClockInAt)}`
          : "Never clocked in"}
      </small>
    );
  return null;
}

function TeamEmploymentForm({
  person,
  busy,
  onSave,
}: {
  person: TeamPerson;
  busy: boolean;
  onSave: (status: EmploymentStatus, leaveEndsOn: string | null) => void;
}) {
  const today = employmentToday();
  const [status, setStatus] = useState<EmploymentStatus>(
    person.employmentStatus,
  );
  const [leaveEndsOn, setLeaveEndsOn] = useState(
    person.leaveEndsOn && person.leaveEndsOn >= today ? person.leaveEndsOn : "",
  );
  const unchanged =
    status === person.employmentStatus &&
    (status !== "on_leave" || leaveEndsOn === (person.leaveEndsOn ?? ""));
  const missingDate = status === "on_leave" && !leaveEndsOn;
  const helpText = employmentOptions.find(
    (option) => option.value === status,
  )?.help;

  return (
    <form
      className="team-employment-form"
      onSubmit={(event) => {
        event.preventDefault();
        if (unchanged || missingDate || busy) return;
        onSave(status, status === "on_leave" ? leaveEndsOn : null);
      }}
    >
      <span className="team-directory-label">Employment status</span>
      <div
        className="team-permission-options"
        role="radiogroup"
        aria-label="Employment status"
      >
        {employmentOptions.map((option) => (
          <label key={option.value}>
            <input
              type="radio"
              name="employment-status"
              value={option.value}
              checked={status === option.value}
              onChange={() => setStatus(option.value)}
            />
            {option.label}
          </label>
        ))}
      </div>
      {status === "on_leave" && (
        <label className="team-employment-date">
          <span>Last day of leave</span>
          <input
            type="date"
            min={today}
            value={leaveEndsOn}
            required
            onChange={(event) => setLeaveEndsOn(event.target.value)}
          />
        </label>
      )}
      <p className="team-status-help">{helpText}</p>
      <button
        className="btn btn-primary btn-block"
        type="submit"
        disabled={busy || unchanged || missingDate}
      >
        {busy ? "Saving…" : "Save status"}
      </button>
    </form>
  );
}

function deviceStatusLabel(person: TeamPerson) {
  if (!person.canAccessClock) return "Not required";
  const activeCount = person.activeDevices.length;
  if (person.pendingDevice)
    return activeCount ? "New device awaiting approval" : "Awaiting approval";
  if (activeCount === 0) return "Not enrolled";
  if (activeCount === 1)
    return person.activeDevices[0].deviceName ?? "Unknown device";
  return `${activeCount} trusted devices`;
}

type TeamView = "people" | "approvals" | "registration";

export default function TeamPage() {
  const [data, setData] = useState<TeamData | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [selectedOutletId, setSelectedOutletId] = useState("");
  const outletId = selectedOutletId || undefined;
  const [pendingRegistrations, setPendingRegistrations] = useState<
    PendingRegistration[]
  >([]);
  const [registrationOutlets, setRegistrationOutlets] = useState<
    RegistrationLinkOutlet[]
  >([]);
  const [registrationBusyKey, setRegistrationBusyKey] = useState("");
  const [issuedResetLink, setIssuedResetLink] = useState("");
  const [message, setMessage] = useState("");
  const [resettingUserId, setResettingUserId] = useState("");
  const [resetUserId, setResetUserId] = useState("");
  const [staffCodeUserId, setStaffCodeUserId] = useState("");
  const [staffCodeDraft, setStaffCodeDraft] = useState("");
  const [staffCodeBusy, setStaffCodeBusy] = useState(false);
  const [deviceActionId, setDeviceActionId] = useState("");
  const [permissionUserId, setPermissionUserId] = useState("");
  const [employmentUserId, setEmploymentUserId] = useState("");
  const [activeTeamView, setActiveTeamView] = useState<TeamView>("people");
  const [openActionMenu, setOpenActionMenu] = useState<string | null>(null);
  const [peopleSearch, setPeopleSearch] = useState("");

  useEffect(() => {
    let active = true;
    loadTeamData(outletId)
      .then((team) => {
        if (!active) return;
        setData(team);
      })
      .catch((error: unknown) => {
        if (active)
          setMessage(
            error instanceof Error
              ? error.message
              : "Could not load team data.",
          );
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [outletId]);

  useEffect(() => {
    let active = true;
    loadRegistrations()
      .then((requests) => {
        if (active) setPendingRegistrations(requests);
      })
      .catch((error: unknown) => {
        if (active)
          setMessage(
            error instanceof Error
              ? error.message
              : "Could not load registrations.",
          );
      });
    loadRegistrationLinks()
      .then((outletLinks) => {
        if (active) setRegistrationOutlets(outletLinks);
      })
      .catch((error: unknown) => {
        if (active)
          setMessage(
            error instanceof Error
              ? error.message
              : "Could not load registration links.",
          );
      });
    return () => {
      active = false;
    };
  }, []);

  const { confirm, confirmDialog } = useConfirmDialog();

  async function refreshRegistrations() {
    const [requests, outletLinks] = await Promise.all([
      loadRegistrations(),
      loadRegistrationLinks(),
    ]);
    setPendingRegistrations(requests);
    setRegistrationOutlets(outletLinks);
  }

  async function handleCreateLink(targetOutletId: string, rotate: boolean) {
    if (registrationBusyKey) return;
    if (
      rotate &&
      !(await confirm({
        title: "Replace registration link?",
        description:
          "The current link and QR code will stop working straight away.",
        confirmLabel: "Replace link",
        tone: "danger",
      }))
    )
      return;
    setRegistrationBusyKey(`outlet:${targetOutletId}`);
    setMessage("");
    try {
      const response = await fetch("/api/registration-links", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ outletId: targetOutletId, rotate }),
      });
      const body = (await response.json().catch(() => ({}))) as {
        error?: string;
      };
      if (!response.ok)
        throw new Error(body.error ?? "Could not create registration link.");
      await refreshRegistrations();
      setMessage(
        rotate ? "Registration link replaced." : "Registration link created.",
      );
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : "Could not create registration link.",
      );
    } finally {
      setRegistrationBusyKey("");
    }
  }

  async function handleAccessChange(
    person: TeamPerson,
    permission: "canAccessClock" | "canAccessBackoffice",
    enabled: boolean,
  ) {
    if (permissionUserId) return;
    const accessLabel =
      permission === "canAccessClock" ? "Clock access" : "Backoffice access";
    if (
      !(await confirm({
        title: enabled
          ? `Grant ${accessLabel} to ${person.name}?`
          : `Remove ${accessLabel} from ${person.name}?`,
        description: enabled
          ? "They will be able to use this area of the app."
          : "They will lose access to this area of the app.",
        confirmLabel: enabled ? "Grant access" : "Remove access",
        tone: enabled ? "default" : "danger",
      }))
    )
      return;
    setPermissionUserId(person.userId);
    setMessage("");
    try {
      const response = await fetch("/api/team/access", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userId: person.userId,
          canAccessClock:
            permission === "canAccessClock" ? enabled : person.canAccessClock,
          canAccessBackoffice:
            permission === "canAccessBackoffice"
              ? enabled
              : person.canAccessBackoffice,
        }),
      });
      const body = await response.json();
      if (!response.ok)
        throw new Error(body.error ?? "Could not update app access.");
      setData(await loadTeamData(outletId));
      setMessage(`App access updated for ${person.name}.`);
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : "Could not update app access.",
      );
      setData(await loadTeamData(outletId));
    } finally {
      setPermissionUserId("");
    }
  }

  async function handleEmploymentChange(
    person: TeamPerson,
    status: EmploymentStatus,
    leaveEndsOn: string | null,
  ) {
    if (employmentUserId) return;
    const isInactive = status === "inactive";
    if (
      !(await confirm({
        title: isInactive
          ? `Mark ${person.name} as inactive?`
          : `Update status for ${person.name}?`,
        description: isInactive
          ? "They lose clock and backoffice access right away. Their history is kept, and you can reactivate them later."
          : "Their access changes right away.",
        confirmLabel: isInactive ? "Mark inactive" : "Save status",
        tone: isInactive ? "danger" : "default",
      }))
    )
      return;
    setEmploymentUserId(person.userId);
    setMessage("");
    try {
      const response = await fetch("/api/team/employment", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userId: person.userId,
          status,
          leaveEndsOn,
        }),
      });
      const body = await response.json();
      if (!response.ok)
        throw new Error(body.error ?? "Could not update status.");
      setData(await loadTeamData(outletId));
      setOpenActionMenu(null);
      setMessage(`Status updated for ${person.name}.`);
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : "Could not update status.",
      );
      setData(await loadTeamData(outletId));
    } finally {
      setEmploymentUserId("");
    }
  }

  async function handleReset(userId: string, memberEmail: string) {
    if (resettingUserId) return;
    setResettingUserId(userId);
    setIssuedResetLink("");
    setMessage("");
    try {
      const response = await fetch("/api/team/reset-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId }),
      });
      const body = await response.json();
      if (!response.ok)
        throw new Error(body.error ?? "Could not create reset link.");
      setIssuedResetLink(body.resetUrl);
      setMessage(`One-time password reset link created for ${memberEmail}.`);
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : "Could not create reset link.",
      );
    } finally {
      setResettingUserId("");
    }
  }

  async function handleStaffCodeSave(userId: string, staffCode: string) {
    if (staffCodeBusy) return;
    setStaffCodeBusy(true);
    setMessage("");
    try {
      const trimmed = staffCode.trim();
      const response = await fetch("/api/team/staff-code", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId, staffCode: trimmed || null }),
      });
      const body = (await response.json().catch(() => ({}))) as {
        error?: string;
      };
      if (!response.ok)
        throw new Error(body.error ?? "Could not update the staff code.");
      setData(await loadTeamData(outletId));
      setStaffCodeUserId("");
      setMessage("Staff code updated.");
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : "Could not update the staff code.",
      );
    } finally {
      setStaffCodeBusy(false);
    }
  }

  function openStaffCodeDialog(person: TeamPerson) {
    setStaffCodeDraft(person.staffCode ?? "");
    setStaffCodeUserId(person.userId);
  }

  async function handleStaffDeviceAction(deviceId: string, action: "revoke") {
    if (deviceActionId) return;
    if (
      !(await confirm({
        title: "Revoke device?",
        description: "This device will no longer be trusted for clocking in.",
        confirmLabel: "Revoke device",
        tone: "danger",
      }))
    )
      return;
    setDeviceActionId(deviceId);
    setMessage("");
    try {
      const response = await fetch(`/api/staff-devices/${deviceId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
      const body = await response.json();
      if (!response.ok)
        throw new Error(body.error ?? "Could not update trusted device.");
      setData(await loadTeamData(outletId));
      setMessage("Staff device revoked.");
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : "Could not update trusted device.",
      );
    } finally {
      setDeviceActionId("");
    }
  }

  async function handleRevokeLink(linkId: string) {
    if (registrationBusyKey) return;
    if (
      !(await confirm({
        title: "Revoke registration link?",
        description:
          "Anyone with this link or QR code will no longer be able to register.",
        confirmLabel: "Revoke link",
        tone: "danger",
      }))
    )
      return;
    setRegistrationBusyKey(`link:${linkId}`);
    setMessage("");
    try {
      const response = await fetch(`/api/registration-links/${linkId}`, {
        method: "DELETE",
      });
      const body = (await response.json().catch(() => ({}))) as {
        error?: string;
      };
      if (!response.ok)
        throw new Error(body.error ?? "Could not revoke registration link.");
      await refreshRegistrations();
      setMessage("Registration link revoked.");
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : "Could not revoke registration link.",
      );
    } finally {
      setRegistrationBusyKey("");
    }
  }

  async function handleRegistrationDecision(
    registration: PendingRegistration,
    action: "approve" | "reject",
  ) {
    if (registrationBusyKey) return;
    const approving = action === "approve";
    if (
      !(await confirm({
        title: approving
          ? `Approve ${registration.name}?`
          : `Reject ${registration.name}?`,
        description: approving
          ? "They will get clock access to this outlet and their device will be approved."
          : "Their registration will be removed.",
        confirmLabel: approving ? "Approve" : "Reject",
        tone: approving ? "default" : "danger",
      }))
    )
      return;
    setRegistrationBusyKey(`reg:${registration.id}:${action}`);
    setMessage("");
    try {
      const response = await fetch(`/api/registrations/${registration.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
      const body = (await response.json().catch(() => ({}))) as {
        error?: string;
      };
      if (!response.ok)
        throw new Error(body.error ?? "Could not update registration.");
      await refreshRegistrations();
      setData(await loadTeamData(outletId));
      setMessage(
        approving
          ? `${registration.name} approved.`
          : `Registration from ${registration.name} rejected.`,
      );
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : "Could not update registration.",
      );
    } finally {
      setRegistrationBusyKey("");
    }
  }

  async function copyRegistrationLink(url: string) {
    try {
      await navigator.clipboard.writeText(url);
      setMessage("Registration link copied.");
    } catch {
      setMessage("Copy failed. Select and copy the registration link.");
    }
  }

  async function copyResetLink() {
    try {
      await navigator.clipboard.writeText(issuedResetLink);
      setMessage("Password reset link copied.");
    } catch {
      setMessage("Copy failed. Select and copy the password reset link.");
    }
  }

  if (isLoading) {
    return (
      <main className="loading-screen" aria-live="polite">
        Loading team…
      </main>
    );
  }

  if (!data) {
    return (
      <main className="auth-screen">
        <section className="auth-panel">
          <p className="eyebrow">TEAM ACCESS</p>
          <h1>Team management</h1>
          <p className="auth-description">
            {message || "Sign in with a backoffice account."}
          </p>
          <Link
            className="btn btn-primary btn-lg btn-block btn-spaced"
            href="/"
          >
            Return to clock
          </Link>
        </section>
      </main>
    );
  }

  const peopleById = new Map<string, TeamPerson>();
  for (const member of data.members) {
    const person = peopleById.get(member.userId);
    if (person) {
      person.assignments.push(member);
      person.canReset ||= member.canReset;
      person.canManageAccess ||= member.canManageAccess;
    } else {
      const devices = data.staffDevices.filter(
        (device) => device.userId === member.userId,
      );
      peopleById.set(member.userId, {
        userId: member.userId,
        name: member.name,
        email: member.email,
        staffCode: member.staffCode,
        profilePhotoUrl: member.profilePhotoUrl,
        assignments: [member],
        canAccessClock: member.canAccessClock,
        canAccessBackoffice: member.canAccessBackoffice,
        canManageAccess: member.canManageAccess,
        canReset: member.canReset,
        pendingDevice: devices.find((device) => device.status === "pending"),
        activeDevices: devices.filter((device) => device.status === "active"),
        employmentStatus: member.employmentStatus,
        leaveEndsOn: member.leaveEndsOn,
        lastClockInAt: member.lastClockInAt,
        clockInStale: member.clockInStale,
      });
    }
  }
  const visiblePeople = Array.from(peopleById.values());
  visiblePeople.sort((left, right) => left.name.localeCompare(right.name));
  const peopleSearchTerm = peopleSearch.trim().toLowerCase();
  const filteredPeople = peopleSearchTerm
    ? visiblePeople.filter((person) => {
        const assignments = person.assignments
          .map((assignment) => assignment.outletName)
          .join(" ");
        return [
          person.name,
          person.email,
          person.staffCode ?? "",
          assignments,
        ].some((value) => value.toLowerCase().includes(peopleSearchTerm));
      })
    : visiblePeople;
  const activePeople = filteredPeople.filter(
    (person) => person.employmentStatus === "active",
  );
  const outletPeopleByName = new Map<string, TeamPerson[]>();
  for (const person of activePeople) {
    if (person.canAccessBackoffice) continue;
    const outletName = person.assignments[0]?.outletName ?? "No outlet";
    const group = outletPeopleByName.get(outletName);
    if (group) group.push(person);
    else outletPeopleByName.set(outletName, [person]);
  }
  const backofficePeople = activePeople.filter(
    (person) => person.canAccessBackoffice,
  );
  const onLeavePeople = filteredPeople.filter(
    (person) => person.employmentStatus === "on_leave",
  );
  const inactivePeople = filteredPeople.filter(
    (person) => person.employmentStatus === "inactive",
  );
  const groupedPeople = [
    ...(backofficePeople.length
      ? [
          {
            key: "backoffice",
            label: "Backoffice users",
            people: backofficePeople,
          },
        ]
      : []),
    ...Array.from(outletPeopleByName.entries())
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([outletName, people]) => ({
        key: `outlet-${outletName}`,
        label: outletName,
        people,
      })),
    ...(onLeavePeople.length
      ? [{ key: "on-leave", label: "On leave", people: onLeavePeople }]
      : []),
    ...(inactivePeople.length
      ? [{ key: "inactive", label: "Inactive", people: inactivePeople }]
      : []),
  ];
  const resetPerson = visiblePeople.find(
    (person) => person.userId === resetUserId,
  );
  const staffCodePerson = visiblePeople.find(
    (person) => person.userId === staffCodeUserId,
  );
  const pendingDeviceCount = data.staffDevices.filter(
    (device) => device.status === "pending",
  ).length;
  const actionPerson = visiblePeople.find(
    (person) => person.userId === openActionMenu,
  );
  const actionPending = actionPerson?.pendingDevice;
  const visiblePendingRegistrations = pendingRegistrations.filter(
    (registration) => !outletId || registration.outletId === outletId,
  );
  const visibleRegistrationOutlets = registrationOutlets.filter(
    (outlet) => !outletId || outlet.outletId === outletId,
  );
  const visibleTeamViews: { id: TeamView; label: string; count?: number }[] = [
    { id: "people", label: "People", count: pendingDeviceCount },
    {
      id: "approvals",
      label: "Approvals",
      count: visiblePendingRegistrations.length,
    },
    { id: "registration", label: "Registration" },
  ];

  return (
    <div className="team-page-content">
      <div className="page-heading">
        <div>
          <p className="eyebrow">
            {data.isSuperAdmin ? "SUPER ADMIN" : "BACKOFFICE ACCESS"}
          </p>
          <h1>Team</h1>
          <p className="subheading">
            {outletId
              ? "Manage people, registrations, and clock-in access for this outlet."
              : "Manage people and access across all your outlets."}
          </p>
        </div>
        {data.outlets.length > 0 && (
          <label className="team-outlet-filter">
            <span>Outlet</span>
            <select
              value={selectedOutletId}
              onChange={(event) => setSelectedOutletId(event.target.value)}
            >
              <option value="">All managed outlets</option>
              {data.outlets.map((outlet) => (
                <option key={outlet.id} value={outlet.id}>
                  {outlet.name}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
      {message && (
        <p className="team-message" role="status" aria-live="polite">
          {message}
        </p>
      )}

      {visibleTeamViews.length > 0 && (
        <nav className="team-view-nav" aria-label="Team sections">
          {visibleTeamViews.map((view) => (
            <button
              className={`team-view-tab${activeTeamView === view.id ? " is-active" : ""}`}
              type="button"
              key={view.id}
              aria-current={activeTeamView === view.id ? "page" : undefined}
              onClick={() => setActiveTeamView(view.id)}
            >
              {view.label}
              {view.count ? <span>{view.count}</span> : null}
            </button>
          ))}
        </nav>
      )}

      <ModalDialog
        open={Boolean(actionPerson)}
        onOpenChange={(open) => {
          if (!open) setOpenActionMenu(null);
        }}
        labelledBy="team-action-title"
      >
        {actionPerson && (
          <div className="dialog-panel">
            <header className="dialog-header">
              <div className="team-action-heading">
                <TeamAvatar
                  name={actionPerson.name}
                  photoUrl={actionPerson.profilePhotoUrl}
                />
                <div>
                  <p className="eyebrow">PERSON</p>
                  <h2 id="team-action-title">{actionPerson.name}</h2>
                </div>
              </div>
              <button
                className="btn btn-ghost btn-icon btn-sm"
                type="button"
                aria-label="Close dialog"
                title="Close dialog"
                onClick={() => setOpenActionMenu(null)}
              >
                <CloseIcon />
              </button>
            </header>
            {actionPerson?.canManageAccess && (
              <TeamEmploymentForm
                key={actionPerson.userId}
                person={actionPerson}
                busy={employmentUserId === actionPerson.userId}
                onSave={(status, leaveEndsOn) =>
                  void handleEmploymentChange(actionPerson, status, leaveEndsOn)
                }
              />
            )}
            <div className="team-action-list">
              {actionPerson?.canReset && (
                <button
                  className="btn btn-secondary btn-block"
                  type="button"
                  onClick={() => {
                    setOpenActionMenu(null);
                    setResetUserId(actionPerson.userId);
                  }}
                >
                  Reset password
                </button>
              )}
              {actionPerson?.canManageAccess && (
                <button
                  className="btn btn-secondary btn-block"
                  type="button"
                  onClick={() => {
                    setOpenActionMenu(null);
                    openStaffCodeDialog(actionPerson);
                  }}
                >
                  Staff code
                </button>
              )}
              {actionPending && (
                <Link
                  className="btn btn-secondary btn-block"
                  href="/corrections/review"
                  onClick={() => setOpenActionMenu(null)}
                >
                  Review request
                </Link>
              )}
              {actionPerson?.activeDevices.map((device) => (
                <button
                  key={device.id}
                  className="btn btn-danger btn-block"
                  type="button"
                  disabled={Boolean(deviceActionId)}
                  onClick={async () => {
                    await handleStaffDeviceAction(device.id, "revoke");
                    setOpenActionMenu(null);
                  }}
                >
                  {deviceActionId === device.id
                    ? "Saving…"
                    : `Revoke ${device.deviceName ?? "device"}`}
                </button>
              ))}
            </div>
          </div>
        )}
      </ModalDialog>

      {confirmDialog}

      <ModalDialog
        open={Boolean(resetPerson)}
        onOpenChange={(open) => {
          if (!open) setResetUserId("");
        }}
        labelledBy="reset-password-title"
      >
        {resetPerson && (
          <div className="dialog-panel">
            <header className="dialog-header">
              <div>
                <p className="eyebrow">ACCOUNT ACCESS</p>
                <h2 id="reset-password-title">Reset password</h2>
              </div>
              <button
                className="btn btn-ghost btn-icon btn-sm"
                type="button"
                aria-label="Close dialog"
                title="Close dialog"
                onClick={() => setResetUserId("")}
              >
                <CloseIcon />
              </button>
            </header>
            <p className="dialog-description">
              Create a one-time link for {resetPerson.email}. It works once and
              expires after 30 minutes.
            </p>
            <div className="dialog-actions">
              <button
                className="btn btn-primary"
                type="button"
                disabled={Boolean(resettingUserId)}
                onClick={async () => {
                  await handleReset(resetPerson.userId, resetPerson.email);
                  setResetUserId("");
                }}
              >
                {resettingUserId === resetPerson.userId
                  ? "Creating…"
                  : "Create reset link"}
              </button>
              <button
                className="btn btn-secondary"
                type="button"
                onClick={() => setResetUserId("")}
              >
                Cancel
              </button>
            </div>
          </div>
        )}
      </ModalDialog>

      <ModalDialog
        open={Boolean(staffCodePerson)}
        onOpenChange={(open) => {
          if (!open) setStaffCodeUserId("");
        }}
        labelledBy="staff-code-title"
      >
        {staffCodePerson && (
          <div className="dialog-panel">
            <header className="dialog-header">
              <div>
                <p className="eyebrow">ACCOUNT ACCESS</p>
                <h2 id="staff-code-title">Staff code</h2>
              </div>
              <button
                className="btn btn-ghost btn-icon btn-sm"
                type="button"
                aria-label="Close dialog"
                title="Close dialog"
                onClick={() => setStaffCodeUserId("")}
              >
                <CloseIcon />
              </button>
            </header>
            <form
              className="timesheet-edit-fields"
              onSubmit={(event) => {
                event.preventDefault();
                void handleStaffCodeSave(
                  staffCodePerson.userId,
                  staffCodeDraft,
                );
              }}
            >
              <label>
                Staff code for {staffCodePerson.name}
                <input
                  maxLength={100}
                  value={staffCodeDraft}
                  onChange={(event) => setStaffCodeDraft(event.target.value)}
                />
              </label>
              <p className="dialog-description">
                Used to match staff in CSV timesheet imports. Use letters,
                numbers, dashes, or underscores. Leave empty to clear it. Each
                code must be unique.
              </p>
              <div className="dialog-actions">
                <button
                  className="btn btn-secondary"
                  type="button"
                  onClick={() => setStaffCodeUserId("")}
                >
                  Cancel
                </button>
                <button
                  className="btn btn-primary"
                  type="submit"
                  disabled={staffCodeBusy}
                >
                  {staffCodeBusy ? "Saving…" : "Save staff code"}
                </button>
              </div>
            </form>
          </div>
        )}
      </ModalDialog>

      {activeTeamView === "people" && (
        <section
          className="team-list-section"
          aria-labelledby="team-members-title"
        >
          <div className="section-heading">
            <div>
              <p className="eyebrow">TEAM ACCESS</p>
              <h2 id="team-members-title">People</h2>
              <p className="team-section-description">
                Manage people, outlet access, and clock-in devices.
              </p>
            </div>
            <div className="team-heading-actions">
              <span className="team-count">{filteredPeople.length}</span>
            </div>
          </div>
          <label className="team-people-search">
            <span>Search people</span>
            <input
              type="search"
              value={peopleSearch}
              placeholder="Name, email, staff code, or outlet"
              onChange={(event) => setPeopleSearch(event.target.value)}
            />
          </label>
          <div className="team-directory" aria-label="Team people">
            <div className="team-mobile-list" aria-label="Mobile team people">
              {groupedPeople.map((section) => (
                <Fragment key={section.key}>
                  <h3 className="team-directory-group">
                    {section.label}
                    <span>{section.people.length}</span>
                  </h3>
                  {section.people.map((person) => (
                    <article className="team-mobile-person" key={person.userId}>
                      <div className="team-mobile-person-main">
                        <TeamAvatar
                          name={person.name}
                          photoUrl={person.profilePhotoUrl}
                        />
                        <div className="team-mobile-person-text">
                          <strong>{person.name}</strong>
                          <small>{person.email}</small>
                          <TeamStatusNote person={person} />
                          <span>
                            {person.assignments
                              .map((assignment) => assignment.outletName)
                              .join(" · ")}
                          </span>
                        </div>
                        {(person.canReset ||
                          person.canManageAccess ||
                          person.pendingDevice ||
                          person.activeDevices.length > 0) && (
                          <TeamCardMenuButton
                            name={person.name}
                            onOpen={() => setOpenActionMenu(person.userId)}
                          />
                        )}
                      </div>
                      <div className="team-mobile-person-meta">
                        <div className="team-mobile-access">
                          <label>
                            <input
                              type="checkbox"
                              checked={person.canAccessClock}
                              disabled={
                                !person.canManageAccess ||
                                permissionUserId === person.userId ||
                                (person.canAccessClock &&
                                  !person.canAccessBackoffice)
                              }
                              onChange={(event) =>
                                void handleAccessChange(
                                  person,
                                  "canAccessClock",
                                  event.target.checked,
                                )
                              }
                            />
                            Clock
                          </label>
                          <label>
                            <input
                              type="checkbox"
                              checked={person.canAccessBackoffice}
                              disabled={
                                !person.canManageAccess ||
                                permissionUserId === person.userId ||
                                (person.canAccessBackoffice &&
                                  !person.canAccessClock)
                              }
                              onChange={(event) =>
                                void handleAccessChange(
                                  person,
                                  "canAccessBackoffice",
                                  event.target.checked,
                                )
                              }
                            />
                            Backoffice
                          </label>
                        </div>
                        <div className="team-mobile-device">
                          <strong>{deviceStatusLabel(person)}</strong>
                          {person.pendingDevice ? (
                            <small>
                              {person.pendingDevice.deviceName ??
                                "Unknown device"}
                            </small>
                          ) : person.activeDevices[0]?.approvedAt ? (
                            <small>
                              {formatExpiry(person.activeDevices[0].approvedAt)}
                            </small>
                          ) : null}
                        </div>
                      </div>
                    </article>
                  ))}
                </Fragment>
              ))}
              {!filteredPeople.length && (
                <p className="team-directory-empty">
                  {peopleSearchTerm
                    ? "No people match your search."
                    : "No team members found."}
                </p>
              )}
            </div>
            {groupedPeople.map((section) => (
              <Fragment key={section.key}>
                <h3 className="team-directory-group">
                  {section.label}
                  <span>{section.people.length}</span>
                </h3>
                {section.people.map((person) => (
                  <article className="team-directory-row" key={person.userId}>
                    <div className="team-directory-person">
                      <TeamAvatar
                        name={person.name}
                        photoUrl={person.profilePhotoUrl}
                      />
                      <div className="team-directory-person-text">
                        <strong>{person.name}</strong>
                        <small>{person.email}</small>
                        <TeamStatusNote person={person} />
                        <span>Staff code: {person.staffCode ?? "Not set"}</span>
                      </div>
                    </div>

                    <div className="team-directory-access">
                      <span className="team-directory-label">Outlets</span>
                      <div className="team-directory-outlets">
                        {person.assignments.map((assignment) => (
                          <span key={assignment.outletId}>
                            {assignment.outletName}
                          </span>
                        ))}
                      </div>
                    </div>

                    <div className="team-directory-apps">
                      <span className="team-directory-label">App access</span>
                      <div className="team-permission-options">
                        <label>
                          <input
                            type="checkbox"
                            checked={person.canAccessClock}
                            disabled={
                              !person.canManageAccess ||
                              permissionUserId === person.userId ||
                              (person.canAccessClock &&
                                !person.canAccessBackoffice)
                            }
                            onChange={(event) =>
                              void handleAccessChange(
                                person,
                                "canAccessClock",
                                event.target.checked,
                              )
                            }
                          />
                          Clock
                        </label>
                        <label>
                          <input
                            type="checkbox"
                            checked={person.canAccessBackoffice}
                            disabled={
                              !person.canManageAccess ||
                              permissionUserId === person.userId ||
                              (person.canAccessBackoffice &&
                                !person.canAccessClock)
                            }
                            onChange={(event) =>
                              void handleAccessChange(
                                person,
                                "canAccessBackoffice",
                                event.target.checked,
                              )
                            }
                          />
                          Backoffice
                        </label>
                      </div>
                    </div>

                    <div className="team-directory-device">
                      <span className="team-directory-label">Device</span>
                      <div className="team-directory-device-status">
                        <strong>{deviceStatusLabel(person)}</strong>
                        {person.pendingDevice ? (
                          <small>
                            {person.pendingDevice.deviceName ??
                              "Unknown device"}
                            {" · "}
                            {formatExpiry(person.pendingDevice.createdAt)}
                          </small>
                        ) : person.activeDevices[0]?.approvedAt ? (
                          <small>
                            {formatExpiry(person.activeDevices[0].approvedAt)}
                          </small>
                        ) : null}
                      </div>
                    </div>

                    <div className="team-directory-actions">
                      {(person.canReset ||
                        person.canManageAccess ||
                        person.pendingDevice ||
                        person.activeDevices.length > 0) && (
                        <TeamCardMenuButton
                          name={person.name}
                          onOpen={() => setOpenActionMenu(person.userId)}
                        />
                      )}
                      {person.canReset && (
                        <button
                          className="btn btn-secondary btn-sm"
                          type="button"
                          onClick={() => setResetUserId(person.userId)}
                        >
                          Reset password
                        </button>
                      )}
                      {person.canManageAccess && (
                        <button
                          className="btn btn-secondary btn-sm"
                          type="button"
                          onClick={() => openStaffCodeDialog(person)}
                        >
                          Staff code
                        </button>
                      )}
                      {person.pendingDevice && (
                        <Link
                          className="btn btn-secondary btn-sm"
                          href="/corrections/review"
                        >
                          Review request
                        </Link>
                      )}
                    </div>
                  </article>
                ))}
              </Fragment>
            ))}
            {!filteredPeople.length && (
              <p className="team-directory-empty">
                {peopleSearchTerm
                  ? "No people match your search."
                  : "No team members found."}
              </p>
            )}
          </div>
          {issuedResetLink && (
            <div className="issued-invite">
              <input
                aria-label="Password reset link"
                readOnly
                value={issuedResetLink}
                onFocus={(event) => event.currentTarget.select()}
              />
              <button
                className="btn btn-secondary btn-sm"
                type="button"
                onClick={copyResetLink}
              >
                Copy link
              </button>
              <p>
                Share this link directly with the team member. It works once and
                expires after 30 minutes.
              </p>
            </div>
          )}
        </section>
      )}

      {activeTeamView === "approvals" && (
        <section
          className="team-list-section"
          aria-labelledby="pending-registrations-title"
        >
          <div className="section-heading">
            <div>
              <p className="eyebrow">REGISTRATION</p>
              <h2 id="pending-registrations-title">Pending approvals</h2>
              <p className="team-section-description">
                Approving grants clock access to the outlet and activates the
                applicant&apos;s device.
              </p>
            </div>
            <span className="team-count">
              {visiblePendingRegistrations.length}
            </span>
          </div>
          <div className="team-table-wrap">
            <table className="team-table">
              <thead>
                <tr>
                  <th>PERSON</th>
                  <th>OUTLET</th>
                  <th>REQUESTED</th>
                  <th>ACTIONS</th>
                </tr>
              </thead>
              <tbody>
                {visiblePendingRegistrations.map((registration) => (
                  <tr key={registration.id}>
                    <td className="team-person-cell">
                      <div className="team-person">
                        <TeamAvatar
                          name={registration.name}
                          photoUrl={registration.photoUrl}
                        />
                        <div className="team-person-text">
                          <strong>{registration.name}</strong>
                          <small>
                            {registration.username} · {registration.email}
                          </small>
                        </div>
                      </div>
                    </td>
                    <td data-label="Outlet">
                      {registration.outletName ?? "—"}
                    </td>
                    <td data-label="Requested">
                      {formatExpiry(registration.requestedAt)}
                    </td>
                    <td
                      data-label="Actions"
                      className="registration-action-cell"
                    >
                      <div className="registration-actions">
                        <button
                          className="btn btn-primary btn-sm"
                          type="button"
                          disabled={Boolean(registrationBusyKey)}
                          onClick={() =>
                            void handleRegistrationDecision(
                              registration,
                              "approve",
                            )
                          }
                        >
                          {registrationBusyKey ===
                          `reg:${registration.id}:approve`
                            ? "Saving…"
                            : "Approve"}
                        </button>
                        <button
                          className="btn btn-danger btn-sm"
                          type="button"
                          disabled={Boolean(registrationBusyKey)}
                          onClick={() =>
                            void handleRegistrationDecision(
                              registration,
                              "reject",
                            )
                          }
                        >
                          {registrationBusyKey ===
                          `reg:${registration.id}:reject`
                            ? "Saving…"
                            : "Reject"}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
                {!visiblePendingRegistrations.length && (
                  <tr>
                    <td colSpan={4} className="empty-table">
                      No pending registrations.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {activeTeamView === "registration" && (
        <section
          className="team-list-section"
          aria-labelledby="registration-links-title"
        >
          <div className="section-heading">
            <div>
              <p className="eyebrow">JOIN LINK</p>
              <h2 id="registration-links-title">Registration links</h2>
              <p className="team-section-description">
                Share the QR code or link with a new person. They fill in their
                own details, and a backoffice user for the outlet approves them.
                Links work until revoked.
              </p>
            </div>
          </div>
          <div className="registration-link-list">
            {visibleRegistrationOutlets.map((outlet) => {
              const link = outlet.link;
              const isBusy = registrationBusyKey.length > 0;
              return (
                <article
                  className="registration-link-card"
                  key={outlet.outletId}
                >
                  {link && (
                    <RegistrationQr url={link.url} label={outlet.outletName} />
                  )}
                  <div className="registration-link-details">
                    <strong>{outlet.outletName}</strong>
                    {link ? (
                      <>
                        <input
                          aria-label={`Registration link for ${outlet.outletName}`}
                          readOnly
                          value={link.url}
                          onFocus={(event) => event.currentTarget.select()}
                        />
                        <small>Created {formatExpiry(link.createdAt)}</small>
                        <div className="registration-actions">
                          <button
                            className="btn btn-secondary btn-sm"
                            type="button"
                            onClick={() => void copyRegistrationLink(link.url)}
                          >
                            Copy link
                          </button>
                          <button
                            className="btn btn-secondary btn-sm"
                            type="button"
                            disabled={isBusy}
                            onClick={() =>
                              void handleCreateLink(outlet.outletId, true)
                            }
                          >
                            {registrationBusyKey === `outlet:${outlet.outletId}`
                              ? "Saving…"
                              : "Replace link"}
                          </button>
                          <button
                            className="btn btn-danger btn-sm"
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleRevokeLink(link.id)}
                          >
                            {registrationBusyKey === `link:${link.id}`
                              ? "Revoking…"
                              : "Revoke"}
                          </button>
                        </div>
                      </>
                    ) : (
                      <>
                        <small>No active registration link.</small>
                        <div className="registration-actions">
                          <button
                            className="btn btn-primary btn-sm"
                            type="button"
                            disabled={isBusy}
                            onClick={() =>
                              void handleCreateLink(outlet.outletId, false)
                            }
                          >
                            {registrationBusyKey === `outlet:${outlet.outletId}`
                              ? "Creating…"
                              : "Create link"}
                          </button>
                        </div>
                      </>
                    )}
                  </div>
                </article>
              );
            })}
            {!visibleRegistrationOutlets.length && (
              <p className="auth-description">
                No outlets are available for registration links.
              </p>
            )}
          </div>
        </section>
      )}
    </div>
  );
}
