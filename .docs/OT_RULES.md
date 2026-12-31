# Overtime Rules - Implementation Guide

## Overview
Overtime uses conditional sudden-death: OT plays normally until both teams score a TD+EP/2pt (7-8 points). Once that happens, sudden-death activates and any score ends the game.

## The Rules

### Regular Season OT
- **10-minute period** (600 seconds)
- Both teams get **2 timeouts** per period
- **Game ends in TIE** if scores are tied at end of period
- **Sudden death activates** after both teams score 7+ (TD+EP or TD+2pt)

### Playoff OT
- **15-minute periods** (900 seconds)
- Both teams get **3 timeouts per 2-period pair**
- Continues to next OT period if **tied at end of period**
- **Sudden death activates** after both teams score 7+ (TD+EP or TD+2pt)

## Sudden Death Logic

### Before Sudden Death (Normal OT Play)
- Multiple possessions can happen in one period
- Teams score 0, 2, 3, 6, 7, or 8 points
- Game continues to next possession or end of period
- Example: 10-10 → 13-10 → 13-18 → 16-21 (all allowed)

### Sudden Death Activation
Triggers when **BOTH conditions** are met:
1. `homeTeamScoredTDWithExtraInOT === true` (scored 7+)
2. `awayTeamScoredTDWithExtraInOT === true` (scored 7+)

Then `suddenDeathActive === true`

### After Sudden Death Activates
- **Any score ends the game immediately** (that team wins)
- Exception: Regular season - if tied at end of period, game ends in TIE
- Playoff continues to next period if tied

## Realistic Outcomes

### Without Sudden Death (Game Continues)
- **10-10 → 13-10** (Home 3, Away 0)
- **10-10 → 13-18** (Home 3, Away 8)
- **10-10 → 13-18 → 16-21** (Multiple possessions, Away wins)

### With Sudden Death Activation (10-10 → 17-17)
- Home scores 7 (TD+EP) → 17-10
- Away scores 7 (TD+EP) → 17-17 ← Sudden Death Activates
- **Regular season:** Game ends TIE at 17-17
- **Playoff:** Continue to 2 OT at 17-17

### With Sudden Death Active (17-17 → 20-17)
- Already tied 17-17 (sudden death active)
- Home scores 3 (FG) → 20-17
- **Game ends immediately** - Home wins

## Scoring Restrictions

### 1st Possession in OT (Opening Drive)
- Can score: **0, 2, 3, or 6** (no EP/2pt attempt)
- Cannot trigger sudden death (max 6)
- Probabilities:
  - 65% → 0 points
  - 10% → 2 points (safety)
  - 10% → 3 points (FG)
  - 15% → 6 points (TD no EP/2pt)

### 2nd+ Possession in OT (All Others)
- Can score: **0, 2, 3, 6, 7, or 8** (EP/2pt allowed)
- Can trigger sudden death (7-8)
- Probabilities:
  - 60% → 0 points
  - 8% → 2 points (safety)
  - 10% → 3 points (FG)
  - 7% → 6 points (TD no EP/2pt)
  - 7% → 7 points (TD + EP made)
  - 8% → 8 points (TD + 2pt made)

## Implementation Details

### State Tracking (`overtime.model.js`)
```javascript
homeTeamScoredTDWithExtraInOT   // true if Home scored 7+
awayTeamScoredTDWithExtraInOT   // true if Away scored 7+
suddenDeathActive                // true when BOTH = true
homeTeamOTPossessions            // Count of Home's possessions
awayTeamOTPossessions            // Count of Away's possessions
```

### Game Flow (`sim.js`)
1. Team possesses and scores
2. Track if team scored 7+ (TD+EP/2pt)
3. Check if sudden death should activate (both teams scored 7+)
4. If sudden death active AND team scored → game ends
5. If both teams have possessed → check end of period
   - Tied: Regular season TIE, Playoff continue to 2 OT
   - Different: Winner determined

## Example Flows

### Flow 1: Sudden Death Activation (17-17)
```
10-10 start
  ↓
Home: 7 (TD+EP) → 17-10
  homeTeamScoredTDWithExtraInOT = true
  ↓
Away: 7 (TD+EP) → 17-17
  awayTeamScoredTDWithExtraInOT = true
  SUDDEN DEATH ACTIVATES ✓
  ↓
END OF PERIOD: 17-17 tied
  Regular: TIE
  Playoff: 2 OT
```

### Flow 2: No Sudden Death Yet (13-18)
```
10-10 start
  ↓
Home: 3 (FG) → 13-10
  homeTeamScoredTDWithExtraInOT = false
  ↓
Away: 8 (TD+2pt) → 13-18
  awayTeamScoredTDWithExtraInOT = true
  BUT Home = false → NO sudden death
  ↓
Game continues with more possessions
  Home: 3 → 16-18
  Away: 3 → 16-21
  ↓
END OF PERIOD: Away leads 16-21
  AWAY WINS (normal scoring, no sudden death needed)
```

### Flow 3: Sudden Death Ends Game (20-17)
```
10-10 start
  ↓
Home: 7 (TD+EP) → 17-10
  ↓
Away: 7 (TD+EP) → 17-17
  SUDDEN DEATH ACTIVATES
  ↓
Next possession (Home): 3 (FG) → 20-17
  suddenDeathActive = true && homePoints > 0
  GAME OVER - Home wins
```

## Testing

See `OT_TESTING.md` for detailed test scenarios and console commands.

## Files Modified

1. `src/website/wwwroot/scripts/view-models/overtime.model.js`
   - Added tracking flags for 7+ scoring
   - Proper sudden death activation logic

2. `src/website/wwwroot/scripts/view-models/sim/sim.js`
   - Track 7+ scores per team
   - Activate sudden death when both teams score 7+
   - End game on score when in sudden death
