# OT Testing Guide

## Quick Setup

```javascript
// Set game to 10-10 at end of Q4
homeTeamScore(10);
awayTeamScore(10);
elapsedTime(899);
AdvanceTime(1);

// In browser UI:
// 1. Click "Start Overtime"
// 2. Choose "Kick" or "Receive"
// 3. Click "Sim Quarter" to advance OT
```

## Test Scenario 1: Sudden Death Activation (17-17 TIE)

**Expected:** Home scores 7, Away scores 7, game ends in TIE

```javascript
homeTeamScore(10); awayTeamScore(10); elapsedTime(899); AdvanceTime(1);

// In browser:
// Sim 1: Home should score 7 (or 0, 2, 3, 6)
//   Check: homeTeamScoredTDWithExtraInOT should be true if 7+
//   Check: suddenDeathActive should still be false (waiting for Away)

// Sim 2: Away should score 7 (or 0, 2, 3, 6, 7, 8)
//   If Away scores 7+:
//     Check: awayTeamScoredTDWithExtraInOT should be true
//     Check: suddenDeathActive should become true ← SUDDEN DEATH ACTIVATED
//   
//   At end of period: 17-17 → "Game Over" (TIE) message
```

**Validation:**
- ✓ Home scores 7 without triggering game end
- ✓ Away scores 7 and sudden death activates
- ✓ Game ends in TIE with 17-17 score
- ✓ No "Game Over" alert until end of period

## Test Scenario 2: No Sudden Death Yet (13-18)

**Expected:** Home scores 3, Away scores 8, game continues (no sudden death)

```javascript
homeTeamScore(10); awayTeamScore(10); elapsedTime(899); AdvanceTime(1);

// In browser:
// Sim 1: Home scores 3 (FG)
//   Check: homeTeamScoredTDWithExtraInOT = false (3 < 7)
//   Check: Score should be 13-10

// Sim 2: Away scores 8 (TD+2pt)
//   Check: awayTeamScoredTDWithExtraInOT = true (8 >= 7)
//   Check: suddenDeathActive should still be false (Home = false)
//   Check: Score should be 13-18
//   Check: Game should NOT end (no sudden death yet)

// Sim 3: Home scores 3 (FG)
//   Check: Score should be 16-18
//   Check: Game still continues

// Sim 4: Away scores 3 (FG)
//   Check: Score should be 16-21
//   Check: At end of period: "Game Over" (Away wins)
```

**Validation:**
- ✓ Home 3 doesn't trigger sudden death (3 < 7)
- ✓ Away 8 doesn't activate sudden death (Home hasn't scored 7+)
- ✓ Multiple possessions happen in one period
- ✓ Game continues until end of period
- ✓ Final score 16-21 is realistic

## Test Scenario 3: Both Score 0 (Tied, Continue to 2 OT)

**Expected:** Home 0, Away 0, go to 2 OT (playoff) or TIE (regular)

```javascript
homeTeamScore(10); awayTeamScore(10); elapsedTime(899); AdvanceTime(1);
// Make sure this is a playoff game if testing "continue to 2 OT"

// In browser:
// Sim 1: Home scores 0
//   Check: Score = 10-10
//   Check: homeTeamScoredTDWithExtraInOT = false
//   Check: Game continues to Away's possession

// Sim 2: Away scores 0
//   Check: Score = 10-10
//   Check: awayTeamScoredTDWithExtraInOT = false
//   Check: Both teams have possessed
//   Check: suddenDeathActive = false
//   
//   At end of period (both possessed, tied):
//     Playoff: Alert "End of 1 OT - [Team] will receive the next kickoff"
//     Regular: "Game Over" (TIE)
```

**Validation:**
- ✓ Both score 0 without triggering game end
- ✓ Game reaches end of period with tied score
- ✓ Playoff continues to next period
- ✓ Regular season ends in TIE

## Test Scenario 4: Sudden Death Active, Then Score (20-17)

**Expected:** Home 7, Away 7 (sudden death active), Home 3 → game ends

```javascript
homeTeamScore(10); awayTeamScore(10); elapsedTime(899); AdvanceTime(1);

// In browser:
// Sim 1: Home scores 7 (TD+EP)
//   Check: Score = 17-10
//   Check: homeTeamScoredTDWithExtraInOT = true
//   Check: suddenDeathActive = false (waiting)

// Sim 2: Away scores 7 (TD+EP)
//   Check: Score = 17-17
//   Check: awayTeamScoredTDWithExtraInOT = true
//   Check: suddenDeathActive = true ← SUDDEN DEATH NOW ACTIVE
//   Check: Game does NOT end yet (still at end of period check)

// At end of period (if playoff continues to 2 OT):
// Sim 3: Next team scores 3
//   Check: suddenDeathActive = true && points > 0
//   Check: "Game Over" alert immediately
//   Check: Score shows 20-17 (or 17-20)
```

**Validation:**
- ✓ Sudden death activates when both reach 7+
- ✓ Game doesn't end immediately at activation
- ✓ Next score after activation ends game
- ✓ Game over alert shows before next possession

## Test Scenario 5: First Possession Can't Score 7+

**Expected:** Home (1st possession) can only score 0, 2, 3, or 6

```javascript
homeTeamScore(10); awayTeamScore(10); elapsedTime(899); AdvanceTime(1);

// In browser:
// Sim 1 (Home's first possession): 
//   Should ONLY see scores: 0, 2, 3, or 6
//   Should NOT see 7 or 8
//   Check: homeTeamScoredTDWithExtraInOT should be false (max 6)

// If score is 10-10 after Home scores 0:
// Sim 2 (Away's first possession):
//   CAN see scores: 0, 2, 3, 6, 7, or 8
//   Check: If Away scores 7+, awayTeamScoredTDWithExtraInOT = true
```

**Validation:**
- ✓ Home's opening drive: only 0, 2, 3, 6
- ✓ Away can score 7-8 on their first possession
- ✓ Opening possession doesn't trigger sudden death

## Validation Checklist

- [ ] Game ends in TIE when both score 0 (regular season)
- [ ] Sudden death activates when both score 7+
- [ ] Game ends on first score after sudden death activation
- [ ] Multiple possessions per period allowed (until sudden death)
- [ ] 17-17 and 18-18 scores are possible
- [ ] 10-10 → 13-10 → 13-18 → 16-21 scenario works
- [ ] Playoff continues to 2 OT when tied
- [ ] Regular season ends in TIE when tied
- [ ] First possession can't score 7+
- [ ] EP/2pt allowed from 2nd possession onward

## Console Debugging

```javascript
// Check OT status
console.log("Home OT Possessions:", homeTeamOTPossessions());
console.log("Away OT Possessions:", awayTeamOTPossessions());
console.log("Home scored 7+:", homeTeamScoredTDWithExtraInOT());
console.log("Away scored 7+:", awayTeamScoredTDWithExtraInOT());
console.log("Sudden Death Active:", suddenDeathActive());
console.log("Current Quarter:", currentQuarter()); // 5 for 1 OT, 6 for 2 OT, etc.
console.log("Is Playoff:", isPlayoffOvertimeGame());
console.log("Game Over:", gameOver());
```

## Common Issues

### Game ends too early (should continue)
- Check if `suddenDeathActive()` is being set incorrectly
- Verify both teams need 7+ to activate, not just one

### Game doesn't end when it should (in sudden death)
- Check if `suddenDeathActive()` check is in the code
- Verify condition: `if (self.suddenDeathActive() && points > 0)`

### Multiple possessions not happening
- Check if game-end logic is triggering too early
- Verify `HandleOTQuarterEnd()` is called only when both possessed

### 17-17 not possible
- Check if `homeTeamScoredTDWithExtraInOT` tracking is working
- Verify sudden death isn't activating prematurely
