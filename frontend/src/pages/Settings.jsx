import {
  User,
  Mail,
  Settings as SettingsIcon,
  Sun,
  Moon,
  ShieldCheck,
  LogOut,
  Lock,
  Save,
  CheckCircle,
  AlertCircle,
  CalendarDays,
} from "lucide-react";

import { useEffect, useState } from "react";
import { useAuth } from "../context/AuthContext";
import { useTheme } from "../context/ThemeContext";
import { useNavigate } from "react-router-dom";
import {
  DEFAULT_GATE_EXAM_DATE,
  getGateExamDate,
  getGateDaysLeft,
  getGateExamYear,
  setGateExamDate,
} from "../data/exam";

export default function Settings() {
  const {
    user,
    logout,
    updateProfile,
    changePassword,
    mustChangePassword,
  } = useAuth();

  const { theme, toggleTheme } =
    useTheme();

  const navigate = useNavigate();

  const isDark = theme === "dark";

  /*
  ====================================================
  PROFILE STATE
  ====================================================
  */

  const [name, setName] =
    useState(user?.name || "");

  const [isSavingProfile, setIsSavingProfile] =
    useState(false);

  const [profileMessage, setProfileMessage] =
    useState("");

  const [profileError, setProfileError] =
    useState("");

  const [examDate, setExamDate] = useState(() => getGateExamDate());
  const [examDateMessage, setExamDateMessage] = useState("");
  const [examDateError, setExamDateError] = useState("");

  function handleExamDateSave(event) {
    event.preventDefault();
    setExamDateMessage("");
    setExamDateError("");
    if (!setGateExamDate(examDate)) {
      setExamDateError("Choose a valid date. Your countdown has not been changed.");
      return;
    }
    setExamDateMessage("Countdown date saved and updated across the app.");
  }

  /*
  ====================================================
  PASSWORD STATE
  ====================================================
  */

  const [currentPassword, setCurrentPassword] =
    useState("");

  const [newPassword, setNewPassword] =
    useState("");

  const [confirmPassword, setConfirmPassword] =
    useState("");

  const [isChangingPassword, setIsChangingPassword] =
    useState(false);

  const [passwordMessage, setPasswordMessage] =
    useState("");

  const [passwordError, setPasswordError] =
    useState("");

  /*
  ====================================================
  KEEP NAME FIELD IN SYNC
  ====================================================
  */

  useEffect(() => {
    setName(user?.name || "");
  }, [user?.name]);

  /*
  ====================================================
  SAVE PROFILE
  ====================================================
  */

  async function handleProfileSave(event) {
    event.preventDefault();

    setProfileMessage("");
    setProfileError("");

    const trimmedName =
      name.trim();

    if (!trimmedName) {
      setProfileError(
        "Name is required."
      );
      return;
    }

    if (trimmedName.length < 2) {
      setProfileError(
        "Name must be at least 2 characters."
      );
      return;
    }

    if (trimmedName.length > 100) {
      setProfileError(
        "Name cannot exceed 100 characters."
      );
      return;
    }

    setIsSavingProfile(true);

    try {
      await updateProfile(
        trimmedName
      );

      setName(trimmedName);

      setProfileMessage(
        "Profile updated successfully."
      );
    } catch (error) {
      setProfileError(
        error?.message ||
          "Could not update profile."
      );
    } finally {
      setIsSavingProfile(false);
    }
  }

  /*
  ====================================================
  CHANGE PASSWORD
  ====================================================
  */

  async function handleChangePassword(
    event
  ) {
    event.preventDefault();

    setPasswordMessage("");
    setPasswordError("");

    if (!currentPassword) {
      setPasswordError(
        "Enter your current password."
      );
      return;
    }

    if (!newPassword) {
      setPasswordError(
        "Enter a new password."
      );
      return;
    }

    if (newPassword.length < 8) {
      setPasswordError(
        "New password must be at least 8 characters."
      );
      return;
    }

    if (newPassword.length > 128) {
      setPasswordError(
        "New password cannot exceed 128 characters."
      );
      return;
    }

    if (
      newPassword !==
      confirmPassword
    ) {
      setPasswordError(
        "New passwords do not match."
      );
      return;
    }

    if (
      currentPassword ===
      newPassword
    ) {
      setPasswordError(
        "New password must be different from the current password."
      );
      return;
    }

    setIsChangingPassword(true);

    try {
      await changePassword(
        currentPassword,
        newPassword
      );

      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");

      setPasswordMessage(
        "Password changed successfully. Your temporary password is no longer valid."
      );
    } catch (error) {
      setPasswordError(
        error?.message ||
          "Could not change password."
      );
    } finally {
      setIsChangingPassword(false);
    }
  }

  /*
  ====================================================
  LOGOUT
  ====================================================
  */

  async function handleLogout() {
    await logout();

    navigate("/login", {
      replace: true,
    });
  }

  const initial =
    user?.name
      ?.trim()
      ?.charAt(0)
      ?.toUpperCase() || "U";

  /*
  ====================================================
  COMMON STYLES
  ====================================================
  */

  const cardClass = isDark
    ? "border-zinc-800 bg-zinc-900/80"
    : "border-gray-200 bg-white";

  const inputClass = isDark
    ? "border-zinc-800 bg-zinc-950 text-white placeholder:text-zinc-600 focus:border-purple-500"
    : "border-gray-200 bg-gray-50 text-gray-900 placeholder:text-gray-400 focus:border-purple-500";

  return (
    <div
      className={`min-h-full w-full overflow-x-hidden px-0.5 py-1 sm:px-4 sm:py-4 lg:px-6 ${
        isDark
          ? "text-white"
          : "text-gray-900"
      }`}
    >
      <div className="mx-auto w-full max-w-4xl space-y-4 sm:space-y-6">

        {/* ====================================================
            HEADER
        ==================================================== */}

        <div
          className={`rounded-2xl border p-5 shadow-sm sm:p-6 ${cardClass}`}
        >
          <div className="flex items-center gap-4">
            <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-purple-600/15 text-xl font-bold text-purple-400">
              {initial}
            </div>

            <div className="min-w-0">
              <h1 className="text-2xl font-bold sm:text-3xl">
                ⚙️ Settings
              </h1>

              <p
                className={`mt-1 text-sm ${
                  isDark
                    ? "text-zinc-500"
                    : "text-gray-500"
                }`}
              >
                Manage your account and app preferences.
              </p>
            </div>
          </div>
        </div>

        {/* ====================================================
            FORCE PASSWORD CHANGE NOTICE
        ==================================================== */}

        {mustChangePassword && (
          <section className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-5 shadow-sm sm:p-6">
            <div className="flex items-start gap-3">
              <div className="rounded-xl bg-amber-500/15 p-2.5 text-amber-600 dark:text-yellow-400">
                <AlertCircle size={21} />
              </div>

              <div>
                <h2 className="font-semibold text-amber-800 dark:text-yellow-300">
                  Password change required
                </h2>

                <p className="mt-1 text-sm leading-6 text-amber-800/85 dark:text-yellow-200/80">
                  An administrator reset your password.
                  You are currently using a temporary
                  password. Please create a new permanent
                  password below.
                </p>
              </div>
            </div>
          </section>
        )}

        {/* ====================================================
            EXAM COUNTDOWN
        ==================================================== */}

        <section className={`rounded-2xl border p-5 shadow-sm sm:p-6 ${cardClass}`}>
          <div className="mb-5 flex items-center gap-3">
            <div className="rounded-xl bg-purple-500/10 p-2.5 text-purple-400">
              <CalendarDays size={21} />
            </div>
            <div>
              <h2 className="font-semibold">Exam countdown</h2>
              <p className={`text-xs ${isDark ? "text-zinc-500" : "text-gray-500"}`}>
                Set the date shown in the sidebar and mobile header.
              </p>
            </div>
          </div>

          <form onSubmit={handleExamDateSave}>
            <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
              <div className="min-w-0 flex-1">
                <label
                  htmlFor="gate-exam-date"
                  className={`mb-2 block text-xs font-medium ${isDark ? "text-zinc-400" : "text-gray-500"}`}
                >
                  Countdown date
                </label>
                <input
                  id="gate-exam-date"
                  type="date"
                  value={examDate}
                  onChange={(event) => {
                    setExamDate(event.target.value);
                    setExamDateMessage("");
                    setExamDateError("");
                  }}
                  required
                  className={`min-h-11 w-full rounded-xl border px-4 text-sm outline-none transition focus:border-purple-500 focus:ring-2 focus:ring-purple-500/20 ${inputClass}`}
                />
              </div>
              <button
                type="submit"
                className="flex min-h-11 items-center justify-center gap-2 rounded-xl bg-purple-600 px-5 py-3 text-sm font-semibold text-white transition hover:bg-purple-700"
              >
                <Save size={17} /> Save date
              </button>
              {examDate !== DEFAULT_GATE_EXAM_DATE && (
                <button
                  type="button"
                  onClick={() => {
                    setExamDate(DEFAULT_GATE_EXAM_DATE);
                    if (setGateExamDate(DEFAULT_GATE_EXAM_DATE)) {
                      setExamDateError("");
                      setExamDateMessage("Default countdown date restored.");
                    }
                  }}
                  className={`min-h-11 rounded-xl border px-4 py-3 text-sm font-medium transition ${isDark ? "border-zinc-700 text-zinc-300 hover:bg-zinc-800" : "border-gray-200 text-gray-700 hover:bg-gray-100"}`}
                >
                  Reset
                </button>
              )}
            </div>
            <p className={`mt-3 text-xs ${isDark ? "text-zinc-500" : "text-gray-500"}`}>
              Current countdown: {getGateDaysLeft(undefined, examDate)} days until GATE {getGateExamYear(examDate)}.
            </p>
            {examDateMessage && (
              <p role="status" className="mt-3 flex items-center gap-2 text-sm text-green-500">
                <CheckCircle size={16} /> {examDateMessage}
              </p>
            )}
            {examDateError && (
              <p role="alert" className="mt-3 flex items-center gap-2 text-sm text-red-400">
                <AlertCircle size={16} /> {examDateError}
              </p>
            )}
          </form>
        </section>

        {/* ====================================================
            PROFILE
        ==================================================== */}

        <section
          className={`rounded-2xl border p-5 shadow-sm sm:p-6 ${cardClass}`}
        >
          <div className="mb-5 flex items-center gap-3">
            <div className="rounded-xl bg-purple-500/10 p-2.5 text-purple-400">
              <User size={21} />
            </div>

            <div>
              <h2 className="font-semibold">
                Profile
              </h2>

              <p
                className={`text-xs ${
                  isDark
                    ? "text-zinc-500"
                    : "text-gray-500"
                }`}
              >
                Update your account information
              </p>
            </div>
          </div>

          <form
            onSubmit={handleProfileSave}
          >
            <div className="grid gap-4 sm:grid-cols-2">

              {/* NAME */}

              <div>
                <label
                  htmlFor="settings-name"
                  className={`mb-2 block text-xs font-medium ${
                    isDark
                      ? "text-zinc-400"
                      : "text-gray-500"
                  }`}
                >
                  Name
                </label>

                <div
                  className={`flex items-center gap-3 rounded-xl border px-4 py-3 transition focus-within:ring-2 focus-within:ring-purple-500/20 ${inputClass}`}
                >
                  <User
                    size={18}
                    className="shrink-0 text-purple-400"
                  />

                  <input
                    id="settings-name"
                    type="text"
                    value={name}
                    onChange={(event) =>
                      setName(
                        event.target.value
                      )
                    }
                    maxLength={100}
                    placeholder="Enter your name"
                    className="min-w-0 flex-1 bg-transparent text-sm outline-none"
                  />
                </div>
              </div>

              {/* EMAIL */}

              <div>
                <label
                  htmlFor="settings-email"
                  className={`mb-2 block text-xs font-medium ${
                    isDark
                      ? "text-zinc-400"
                      : "text-gray-500"
                  }`}
                >
                  Email
                </label>

                <div
                  className={`flex items-center gap-3 rounded-xl border px-4 py-3 opacity-70 ${inputClass}`}
                >
                  <Mail
                    size={18}
                    className="shrink-0 text-purple-400"
                  />

                  <input
                    id="settings-email"
                    type="email"
                    value={user?.email || ""}
                    disabled
                    readOnly
                    className="min-w-0 cursor-not-allowed flex-1 bg-transparent text-sm outline-none"
                  />
                </div>

                <p
                  className={`mt-2 text-[11px] ${
                    isDark
                      ? "text-zinc-600"
                      : "text-gray-400"
                  }`}
                >
                  Email address cannot be changed.
                </p>
              </div>
            </div>

            {profileMessage && (
              <div className="mt-4 flex items-center gap-2 rounded-xl border border-green-500/20 bg-green-500/10 px-4 py-3 text-sm text-emerald-700 dark:text-green-400">
                <CheckCircle size={17} />
                <span>
                  {profileMessage}
                </span>
              </div>
            )}

            {profileError && (
              <div className="mt-4 flex items-center gap-2 rounded-xl border border-red-500/20 bg-red-500/10 px-4 py-3 text-sm text-red-600 dark:text-red-400">
                <AlertCircle size={17} />
                <span>
                  {profileError}
                </span>
              </div>
            )}

            <div className="mt-5 flex justify-end">
              <button
                type="submit"
                disabled={
                  isSavingProfile
                }
                className="flex items-center justify-center gap-2 rounded-xl bg-purple-600 px-5 py-3 text-sm font-semibold text-white transition hover:bg-purple-700 disabled:cursor-not-allowed disabled:opacity-60"
              >
                <Save size={17} />

                {isSavingProfile
                  ? "Saving..."
                  : "Save Changes"}
              </button>
            </div>
          </form>
        </section>

        {/* ====================================================
            SECURITY / CHANGE PASSWORD
        ==================================================== */}

        <section
          className={`rounded-2xl border p-5 shadow-sm sm:p-6 ${
            mustChangePassword
              ? "border-yellow-500/40"
              : cardClass
          }`}
        >
          <div className="mb-5 flex items-center gap-3">
            <div className="rounded-xl bg-blue-500/10 p-2.5 text-blue-400">
              <Lock size={21} />
            </div>

            <div>
              <h2 className="font-semibold">
                {mustChangePassword
                  ? "Create New Password"
                  : "Change Password"}
              </h2>

              <p
                className={`text-xs ${
                  isDark
                    ? "text-zinc-500"
                    : "text-gray-500"
                }`}
              >
                {mustChangePassword
                  ? "Replace your temporary password with a permanent password."
                  : "Update your account password"}
              </p>
            </div>
          </div>

          <form
            onSubmit={handleChangePassword}
          >
            <div className="space-y-4">

              {/* CURRENT PASSWORD */}

              <div>
                <label
                  htmlFor="current-password"
                  className={`mb-2 block text-xs font-medium ${
                    isDark
                      ? "text-zinc-400"
                      : "text-gray-500"
                  }`}
                >
                  Current Password
                </label>

                <div
                  className={`flex items-center gap-3 rounded-xl border px-4 py-3 transition focus-within:ring-2 focus-within:ring-purple-500/20 ${inputClass}`}
                >
                  <Lock
                    size={18}
                    className="shrink-0 text-blue-400"
                  />

                  <input
                    id="current-password"
                    type="password"
                    value={
                      currentPassword
                    }
                    onChange={(event) =>
                      setCurrentPassword(
                        event.target.value
                      )
                    }
                    autoComplete="current-password"
                    placeholder={
                      mustChangePassword
                        ? "Enter temporary password"
                        : "Enter current password"
                    }
                    className="min-w-0 flex-1 bg-transparent text-sm outline-none"
                  />
                </div>
              </div>

              {/* NEW PASSWORD */}

              <div>
                <label
                  htmlFor="new-password"
                  className={`mb-2 block text-xs font-medium ${
                    isDark
                      ? "text-zinc-400"
                      : "text-gray-500"
                  }`}
                >
                  New Password
                </label>

                <div
                  className={`flex items-center gap-3 rounded-xl border px-4 py-3 transition focus-within:ring-2 focus-within:ring-purple-500/20 ${inputClass}`}
                >
                  <Lock
                    size={18}
                    className="shrink-0 text-blue-400"
                  />

                  <input
                    id="new-password"
                    type="password"
                    value={newPassword}
                    onChange={(event) =>
                      setNewPassword(
                        event.target.value
                      )
                    }
                    autoComplete="new-password"
                    placeholder="Enter new password"
                    className="min-w-0 flex-1 bg-transparent text-sm outline-none"
                  />
                </div>

                <p
                  className={`mt-2 text-[11px] ${
                    isDark
                      ? "text-zinc-600"
                      : "text-gray-400"
                  }`}
                >
                  Minimum 8 characters.
                </p>
              </div>

              {/* CONFIRM PASSWORD */}

              <div>
                <label
                  htmlFor="confirm-password"
                  className={`mb-2 block text-xs font-medium ${
                    isDark
                      ? "text-zinc-400"
                      : "text-gray-500"
                  }`}
                >
                  Confirm New Password
                </label>

                <div
                  className={`flex items-center gap-3 rounded-xl border px-4 py-3 transition focus-within:ring-2 focus-within:ring-purple-500/20 ${inputClass}`}
                >
                  <Lock
                    size={18}
                    className="shrink-0 text-blue-400"
                  />

                  <input
                    id="confirm-password"
                    type="password"
                    value={
                      confirmPassword
                    }
                    onChange={(event) =>
                      setConfirmPassword(
                        event.target.value
                      )
                    }
                    autoComplete="new-password"
                    placeholder="Confirm new password"
                    className="min-w-0 flex-1 bg-transparent text-sm outline-none"
                  />
                </div>
              </div>
            </div>

            {passwordMessage && (
              <div className="mt-4 flex items-center gap-2 rounded-xl border border-green-500/20 bg-green-500/10 px-4 py-3 text-sm text-emerald-700 dark:text-green-400">
                <CheckCircle size={17} />
                <span>
                  {passwordMessage}
                </span>
              </div>
            )}

            {passwordError && (
              <div className="mt-4 flex items-center gap-2 rounded-xl border border-red-500/20 bg-red-500/10 px-4 py-3 text-sm text-red-600 dark:text-red-400">
                <AlertCircle size={17} />
                <span>
                  {passwordError}
                </span>
              </div>
            )}

            <div className="mt-5 flex justify-end">
              <button
                type="submit"
                disabled={
                  isChangingPassword
                }
                className="flex items-center justify-center gap-2 rounded-xl bg-blue-600 px-5 py-3 text-sm font-semibold text-white transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60"
              >
                <Lock size={17} />

                {isChangingPassword
                  ? "Changing..."
                  : mustChangePassword
                  ? "Set Permanent Password"
                  : "Change Password"}
              </button>
            </div>
          </form>
        </section>

        {/* ====================================================
            APPEARANCE
        ==================================================== */}

        <section
          className={`rounded-2xl border p-5 shadow-sm sm:p-6 ${cardClass}`}
        >
          <div className="mb-5 flex items-center gap-3">
            <div className="rounded-xl bg-purple-500/10 p-2.5 text-purple-400">
              <SettingsIcon size={21} />
            </div>

            <div>
              <h2 className="font-semibold">
                Appearance
              </h2>

              <p
                className={`text-xs ${
                  isDark
                    ? "text-zinc-500"
                    : "text-gray-500"
                }`}
              >
                Customize how the tracker looks
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={toggleTheme}
            className={`flex w-full items-center justify-between rounded-xl border p-4 text-left transition ${
              isDark
                ? "border-zinc-800 bg-zinc-950 hover:border-zinc-700"
                : "border-gray-200 bg-gray-50 hover:border-gray-300"
            }`}
          >
            <div className="flex items-center gap-3">
              {isDark ? (
                <Moon
                  size={20}
                  className="text-purple-400"
                />
              ) : (
                <Sun
                  size={20}
                  className="text-purple-500"
                />
              )}

              <div>
                <p className="text-sm font-medium">
                  {isDark
                    ? "Dark Mode"
                    : "Light Mode"}
                </p>

                <p
                  className={`mt-0.5 text-xs ${
                    isDark
                      ? "text-zinc-500"
                      : "text-gray-500"
                  }`}
                >
                  Click to switch theme
                </p>
              </div>
            </div>

            <div
              className={`relative h-6 w-11 rounded-full ${
                isDark
                  ? "bg-purple-600"
                  : "bg-gray-300"
              }`}
            >
              <div
                className={`absolute top-1 h-4 w-4 rounded-full bg-white shadow-sm transition-transform ${
                  isDark
                    ? "translate-x-6"
                    : "translate-x-1"
                }`}
              />
            </div>
          </button>
        </section>

        {/* ====================================================
            ACCOUNT
        ==================================================== */}

        <section
          className={`rounded-2xl border p-5 shadow-sm sm:p-6 ${cardClass}`}
        >
          <div className="mb-5 flex items-center gap-3">
            <div className="rounded-xl bg-green-500/10 p-2.5 text-green-400">
              <ShieldCheck size={21} />
            </div>

            <div>
              <h2 className="font-semibold">
                Account
              </h2>

              <p
                className={`text-xs ${
                  isDark
                    ? "text-zinc-500"
                    : "text-gray-500"
                }`}
              >
                Manage your signed-in account
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleLogout}
            className={`flex w-full items-center gap-3 rounded-xl border px-4 py-3 text-sm font-medium transition ${
              isDark
                ? "border-red-500/10 text-red-400 hover:bg-red-950/30"
                : "border-red-100 text-red-600 hover:bg-red-50"
            }`}
          >
            <LogOut size={18} />
            Logout
          </button>
        </section>

      </div>
    </div>
  );
}
