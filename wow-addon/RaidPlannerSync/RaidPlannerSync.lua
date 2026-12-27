-- RaidPlannerSync: Bridges RaidPlanner Desktop Companion directly into Gargul SoftRes
-- Writes zero changes to SavedVariables\Gargul.lua directly — instead calls Gargul's
-- official SoftRes:import(...) API on login / /reload / /rpsync.

RaidPlannerSyncDB = RaidPlannerSyncDB or {}

local ADDON_PREFIX = "|cff5865f2[RaidPlannerSync]|r "

local function Print(msg)
  DEFAULT_CHAT_FRAME:AddMessage(ADDON_PREFIX .. tostring(msg))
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
frame:SetScript("OnEvent", function(_, event)
  if event ~= "PLAYER_ENTERING_WORLD" then
    return
  end
  frame:UnregisterEvent("PLAYER_ENTERING_WORLD")
  -- Wait briefly so Gargul finishes initializing before we call SoftRes:import()
  if C_Timer and C_Timer.After then
    C_Timer.After(2.5, function()
      ImportSyncedData(false, false)
    end)
  else
    ImportSyncedData(false, false)
  end
end)

SLASH_RAIDPLANNERSYNC1 = "/rpsync"
SLASH_RAIDPLANNERSYNC2 = "/raidplannersync"
SlashCmdList["RAIDPLANNERSYNC"] = function(msg)
  local cmd = strlower(strtrim(msg or ""))
  if cmd == "status" then
    local data = _G.RaidPlannerSyncData
    if not data or not data.gargulString or data.gargulString == "" then
      Print("No synced data found in SyncData.lua yet.")
      return
    end
    local versionKey = tostring(data.weekId or "") .. ":" .. tostring(data.dataHash or data.exportedAt or "")
    local loaded = (RaidPlannerSyncDB.lastImportedKey == versionKey) and "Yes" or "Pending (/rpsync)"
    Print(
      string.format(
        "Week: %s | SRs: %d | HRs: %d | BLP: %d | Loaded: %s",
        tostring(data.weekLabel or "Unknown"),
        tonumber(data.reserveCount) or 0,
        tonumber(data.hardReserveCount) or 0,
        tonumber(data.bonusRollCount) or 0,
        loaded
      )
    )
    return
  elseif cmd == "open" or cmd == "broadcast" then
    ImportSyncedData(true, true)
    return
  end
  ImportSyncedData(true, false)
end
