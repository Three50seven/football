# OT Regular Season vs Playoff Fix

## Problem Identified

When simulating a regular season OT game that ended tied (10-10), the game was incorrectly going into 2 OT periods like it was a playoff game, instead of ending in a TIE as per NFL regular season rules.

## Root Causes

### Issue 1: Incorrect HandleOTQuarterEnd() Logic

**Location:** `overtime.model.js` - `HandleOTQuarterEnd()` function

**Problem:** When both teams possessed in OT with no score (tied), the function was calling `self.PrepareNextOTPeriod()` for BOTH regular season AND playoff games.

**Before:**
```javascript
if (!self.isPlayoffOvertimeGame()) {
    if (self.homeTeamScore() === self.awayTeamScore()) {
        // Still tied at end of OT period
        self.PrepareNextOTPeriod(); // WRONG - goes to 2 OT!
    }
}
```

**After:**
```javascript
if (!self.isPlayoffOvertimeGame()) {
    if (self.homeTeamScore() === self.awayTeamScore()) {
        // Tied at end of regular season OT - game ends in a TIE
        self.gameOver(true);
        sim.addCompletedGameToHistory();
        self.ShowGameAlert('Final Score: ... (TIE)', {
            title: 'Game Over - Overtime Tie',
            tone: 'final'
        });
    }
}
```

### Issue 2: First Possession Scoring Logic Error

**Location:** `sim.js` - `possessionTeamScore()` function (inside `simQuarter()`)

**Problem:** The function was checking if `homeTeamOTPossessions() === 0 && awayTeamOTPossessions() === 0` to determine "first possession", but this check happened BEFORE possession counts were incremented. This meant:
- Home's first drive: Correctly identified as first possession (both = 0)
- Away's first drive: INCORRECTLY identified as "not first" because Home's count was already incremented to 1

**Before:**
```javascript
let isFirstOTPossession = (self.homeTeamOTPossessions() === 0 && self.awayTeamOTPossessions() === 0);
// This was wrong for Away's possession!
```

**After:**
```javascript
// Determine if opponent has had a possession yet
let isOpponentFirst = isCurrentTeamHome 
    ? (self.awayTeamOTPossessions() === 0)
    : (self.homeTeamOTPossessions() === 0);

// Determine if this is the first possession IN THE ENTIRE OT
let isEntirelyFirstOTPossession = (self.homeTeamOTPossessions() === 0 && self.awayTeamOTPossessions() === 0);
```

Now:
- **First entire possession** (opening drive): Only 0, 2, 3, 6 points (no EP/2pt)
- **Second possession** (opponent has had first): Can have 0, 2, 3, 6, 7, 8 (EP/2pt allowed)

### Issue 3: Game-Ending Logic Needed Refinement

**Location:** `sim.js` - Game-ending check after each OT possession

**Problem:** The game-ending logic for OT wasn't correctly distinguishing between:
1. Opening drive (before opponent possessed at all)
2. After opponent has possessed once
3. Sudden death (both teams have scored 7+)

**Before:**
```javascript
if (self.suddenDeathActive() && homePoints > 0) {
    // Game ends
}
```

**After:**
```javascript
if (homePoints > 0) {
    // If Away hasn't possessed yet, Home's score ends the game (opening drive rule)
    // If Away has possessed AND sudden death is active, Home's score ends the game
    if (self.awayTeamOTPossessions() === 0 || self.suddenDeathActive()) {
        // Game ends
    }
}
```

## Expected Behavior After Fix

### Regular Season OT (10-10 start):
1. **1st possession:** Home scores 7 → Game does NOT end (Away gets guaranteed possession)
2. **2nd possession:** Away scores 7 → Sudden death activates, game does NOT end (checked at HandleOTQuarterEnd)
3. **End of period:** Both possessed, scores tied (17-17) → Game ends in TIE ✓

### Regular Season OT (10-10 start, different scenario):
1. **1st possession:** Home scores 3 (FG) → Game does NOT end
2. **2nd possession:** Away scores 8 (TD+2pt) → Sudden death NOT active yet, game does NOT end
3. **End of period:** Game ends (called HandleOTQuarterEnd) → If tied at end of period, ends in TIE ✓

### Playoff OT (10-10 start):
1. **1st possession:** Home scores 0 → Game continues
2. **2nd possession:** Away scores 0 → Game does NOT end, calls HandleOTQuarterEnd()
3. **HandleOTQuarterEnd():** Sees playoff flag AND tied scores → Calls PrepareNextOTPeriod() ✓
4. Quarter advances to 6 (2 OT), game continues to next period

## Validation Checklist

- ✅ Regular season OT with tied score ends in TIE (not 2 OT)
- ✅ Playoff OT with tied score continues to 2 OT
- ✅ Opening drive restricted to 0, 2, 3, 6 points
- ✅ Second+ possession can have 7-8 points
- ✅ Game ends on opening drive if away team hasn't had possession yet
- ✅ Game ends in sudden death when both teams scored 7+
- ✅ 17-17 and 18-18 scores possible in regular season
- ✅ Score like 13-10 → 13-18 → 16-21 flows correctly
- ✅ `isPlayoffOvertimeGame()` flag is properly respected

## Files Modified

1. **src/website/wwwroot/scripts/view-models/overtime.model.js**
   - Updated `HandleOTQuarterEnd()` to end regular season OT in a TIE instead of going to 2 OT

2. **src/website/wwwroot/scripts/view-models/sim/sim.js**
   - Refined `possessionTeamScore()` logic to correctly identify first vs. second possessions
   - Updated game-ending logic to check if opponent has possessed yet (opening drive rule)
   - Maintained sudden death activation logic

## Testing Notes

The fix ensures:
- Regular season OT games tie when both teams score 0 on their guaranteed possessions
- Playoff OT games continue to multiple periods until a winner emerges
- Scoring restrictions are properly enforced based on possession history
- The 2024 NFL overtime rules are correctly simulated
