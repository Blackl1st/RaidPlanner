-- RaidPlannerSync: Bridges RaidPlanner Desktop Companion directly into Gargul SoftRes
-- AND records real boss-kill raid attendance (ENCOUNTER_END) in RaidPlannerSyncDB.attendance.
-- Never writes to SavedVariables\Gargul.lua directly — calls Gargul's official SoftRes:import().

RaidPlannerSyncDB = RaidPlannerSyncDB or {}
RaidPlannerSyncDB.attendance = RaidPlannerSyncDB.attendance or {}

local ADDON_PREFIX = "|cff5865f2[RaidPlannerSync]|r "
local MAX_ATTENDANCE_ENTRIES = 400

local function Print(msg)
  DEFAULT_CHAT_FRAME:AddMessage(ADDON_PREFIX .. tostring(msg))
end

local function NormalizeRaidName(rawName)
  local n = strtrim(tostring(rawName or ""))
  return n ~= "" and n or "Unknown Instance"
end

local function RecordAttendanceSnapshot(encounterName, forcePrint)
  if not IsInRaid() then
    if forcePrint then
      Print("You are not currently in a raid group.")
    end
    return false
  end

  local instanceName, instanceType = GetInstanceInfo()
  if not forcePrint and instanceType ~= "raid" then
    return false
  end

  local members = {}
  local numMembers = GetNumGroupMembers() or 0
  for i = 1, numMembers do
    local name, _, _, _, _, classFile = GetRaidRosterInfo(i)
    if name and name ~= "" then
      local cleanName = name:match("^([^%-]+)") or name
      table.insert(members, {
        name = strtrim(cleanName),
        class = classFile and strlower(classFile) or "",
      })
    end
  end

  if #members == 0 then
    if forcePrint then
      Print("Could not read any raid members.")
    end
    return false
  end

  local ts = time()
  local encLabel = strtrim(tostring(encounterName or "Manual Snapshot"))
  if encLabel == "" then
    encLabel = "Manual Snapshot"
  end

  RaidPlannerSyncDB.attendance = RaidPlannerSyncDB.attendance or {}
  local dedupeKey = tostring(ts) .. ":" .. encLabel .. ":" .. tostring(#members)

  table.insert(RaidPlannerSyncDB.attendance, {
    dedupeKey = dedupeKey,
    timestamp = ts,
    instanceName = NormalizeRaidName(instanceName),
    encounterName = encLabel,
    memberCount = #members,
    members = members,
  })

  while #RaidPlannerSyncDB.attendance > MAX_ATTENDANCE_ENTRIES do
    table.remove(RaidPlannerSyncDB.attendance, 1)
  end

  Print(
    string.format(
      "|cff23a559Recorded attendance|r for %s — %s (%d raiders). Will sync on /reload or logout.",
      encLabel,
      NormalizeRaidName(instanceName),
      #members
    )
  )
  return true
end

local function ImportSyncedData(force, openOverview)
  local data = _G.RaidPlannerSyncData
  if not data or type(data) ~= "table" or not data.gargulString or data.gargulString == "" then
    if force then
      Print("No synced Soft-Res data found yet. Click 'Sync SR to Gargul Addon' in the desktop app, then /reload.")
    end
    return false
  end

  local versionKey = tostring(data.weekId or "") .. ":" .. tostring(data.dataHash or data.exportedAt or "")
  if not force and RaidPlannerSyncDB.lastImportedKey == versionKey then
    return false
  end

  local GL = _G.Gargul
  if not GL or not GL.SoftRes or type(GL.SoftRes.import) ~= "function" then
    if force then
      Print("|cffff5555Gargul is not ready yet. Make sure Gargul is enabled and try /rpsync again.|r")
    end
    return false
  end

  local ok, result = pcall(function()
    return GL.SoftRes:import(data.gargulString, openOverview and true or false)
  end)

  if not ok then
    Print("|cffff5555Import error: " .. tostring(result) .. "|r")
    return false
  end

  if result == false then
    Print("|cffff5555Gargul rejected the synced SR string. Try refreshing the week in the desktop app.|r")
    return false
  end

  RaidPlannerSyncDB.lastImportedKey = versionKey
  RaidPlannerSyncDB.lastImportedAt = time()

  local label = tostring(data.weekLabel or "Active Week")
  local srCount = tonumber(data.reserveCount) or 0
  local hrCount = tonumber(data.hardReserveCount) or 0
  local blpCount = tonumber(data.bonusRollCount) or 0
  Print(
    string.format(
      "|cff23a559Imported %s|r (%d SRs, %d HRs, %d Bonus Rolls) into Gargul!",
      label,
      srCount,
      hrCount,
      blpCount
    )
  )
  return true
end

local frame = CreateFrame("Frame")
frame:RegisterEvent("PLAYER_ENTERING_WORLD")
frame:RegisterEvent("ENCOUNTER_END")
frame:SetScript("OnEvent", function(_, event, encounterID, encounterName, difficultyID, groupSize, success)
  if event == "PLAYER_ENTERING_WORLD" then
    frame:UnregisterEvent("PLAYER_ENTERING_WORLD")
    if C_Timer and C_Timer.After then
      C_Timer.After(2.5, function()
        ImportSyncedData(false, false)
      end)
    else
      ImportSyncedData(false, false)
    end
  elseif event == "ENCOUNTER_END" then
    if success == 1 then
      RecordAttendanceSnapshot(encounterName or ("Boss " .. tostring(encounterID or "")), false)
    end
  end
end)

SLASH_RAIDPLANNERSYNC1 = "/rpsync"
SLASH_RAIDPLANNERSYNC2 = "/raidplannersync"
SlashCmdList["RAIDPLANNERSYNC"] = function(msg)
  local cmd = strlower(strtrim(msg or ""))
  if cmd == "attend" or cmd == "attendance" then
    if cmd == "attend" then
      RecordAttendanceSnapshot("Manual Snapshot", true)
    else
      local count = RaidPlannerSyncDB.attendance and #RaidPlannerSyncDB.attendance or 0
      Print(string.format("Attendance snapshots saved locally: %d (use /rpsync attend to log right now).", count))
    end
    return
  elseif cmd == "status" then
    local data = _G.RaidPlannerSyncData
    local attendCount = RaidPlannerSyncDB.attendance and #RaidPlannerSyncDB.attendance or 0
    if not data or not data.gargulString or data.gargulString == "" then
      Print(string.format("No synced SR data yet. | Attendance snapshots: %d", attendCount))
      return
    end
    local versionKey = tostring(data.weekId or "") .. ":" .. tostring(data.dataHash or data.exportedAt or "")
    local loaded = (RaidPlannerSyncDB.lastImportedKey == versionKey) and "Yes" or "Pending (/rpsync)"
    Print(
      string.format(
        "Week: %s | SRs: %d | HRs: %d | BLP: %d | Loaded: %s | Attendance: %d",
        tostring(data.weekLabel or "Unknown"),
        tonumber(data.reserveCount) or 0,
        tonumber(data.hardReserveCount) or 0,
        tonumber(data.bonusRollCount) or 0,
        loaded,
        attendCount
      )
    )
    return
  elseif cmd == "open" or cmd == "broadcast" then
    ImportSyncedData(true, true)
    return
  end
  ImportSyncedData(true, false)
end
