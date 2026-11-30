# Extra Point Statistics Implementation Summary

## Overview
Added "Extra Point Attempts" and "Extra Points Made" statistics to both the pause overlay and main "Other game info" sections of the Football application.

## Changes Made

### 1. **GamePlayStatRecord Constructor** ([constructors.js](/C:/Projects/Learning_Repos/football/football/src/website/wwwroot/scripts/modules/constructors.js))
   - Added two new parameters: `totalExtraPointAttempts` and `totalExtraPointsMade`
   - These properties track the number of extra point attempts and successful extra points for each team

### 2. **PlayResult Constructor** ([constructors.js](/C:/Projects/Learning_Repos/football/football/src/website/wwwroot/scripts/modules/constructors.js))
   - Added two new properties:
     - `isExtraPointAttempt`: Marks when a play is an extra point attempt
     - `isExtraPointMade`: Marks when an extra point attempt is successful

### 3. **Game Statistics Model** ([stats.model.js](/C:/Projects/Learning_Repos/football/football/src/website/wwwroot/scripts/view-models/game-stats/stats.model.js))
   - **gameStatRows()** function: Added two new stat definitions:
     - `['Extra Point Attempts', 'totalExtraPointAttempts']`
     - `['Extra Points Made', 'totalExtraPointsMade']`
   - **UpdateGameStat()** function: Enhanced to accumulate extra point stats:
     ```javascript
     team.totalExtraPointAttempts = (team.totalExtraPointAttempts || 0) + (teamStatUpdates.totalExtraPointAttempts || 0);
     team.totalExtraPointsMade = (team.totalExtraPointsMade || 0) + (teamStatUpdates.totalExtraPointsMade || 0);
     ```

### 4. **Playmaker Logic** ([playmaker.js](/C:/Projects/Learning_Repos/football/football/src/website/wwwroot/scripts/view-models/play-maker/playmaker.js))
   - **Kickoff handler** (~line 820-830): 
     - Detects extra point kicks using `kickoffType === KICKOFF_TYPES.EXTRAPOINT`
     - Creates PlayResult with `isExtraPointAttempt` and `isExtraPointMade` flags
   
   - **recordGameStats()** function (~line 1430-1440):
     - Tracks extra point attempts using `isExtraPoint` detection
     - Marks attempts when `thisPlaysResult.isExtraPointAttempt || (isExtraPoint && !isReturn)`
     - Marks made attempts when result text includes "GOOD" and not "NO GOOD"

### 5. **Test Updates** ([game-play-stats.test.cjs](/C:/Projects/Learning_Repos/football/football/src/website/test/game-play-stats.test.cjs))
   - Updated "stat rows include every displayed stat" test to expect 19 rows (up from 17)
   - Updated "real Knockout bindings" test to expect 19 stat rows
   - Both tests now verify extra point stats are properly included

## User Interface Updates
The extra point stats are automatically displayed in:
- **Pause Overlay**: Game info section during pause
- **Main "Other Game Info" Section**: Expandable game statistics panel

The stats are presented in the same table format as other statistics:
| Stat | Home Team | Away Team |
|------|-----------|-----------|
| Extra Point Attempts | X | Y |
| Extra Points Made | X | Y |

## Testing
- ✓ All stat row tests pass (19 stat definitions verified)
- ✓ Knockout bindings tests pass (both teams receive updates)
- ✓ Bundles built successfully:
  - `game-stat-bundle.min.js` - 8,497 bytes
  - `main-game-bundle.min.js` - 189,618 bytes
  - `play-maker-bundle.min.js` - 102,593 bytes

## Technical Details
- **Data Flow**: 
  1. Extra point attempt occurs → `PlayResult` marked with extra point flags
  2. Play recorded → `recordGameStats()` detects extra point and increments stats
  3. Stats updated → `UpdateGameStat()` accumulates totals in `gamePlayStats`
  4. UI renders → `gameStatRows()` creates display rows including new extra point stats

- **Backward Compatibility**: 
  - New parameters default to 0 if not provided
  - Uses OR operators for safe accumulation: `(team.totalExtraPointAttempts || 0)`
  - Existing functionality unaffected

## Files Modified
1. `src/website/wwwroot/scripts/modules/constructors.js`
2. `src/website/wwwroot/scripts/view-models/game-stats/stats.model.js`
3. `src/website/wwwroot/scripts/view-models/play-maker/playmaker.js`
4. `src/website/test/game-play-stats.test.cjs`

## Build Artifacts Generated
- Minified bundles automatically generated and deployed to `wwwroot/content/js`
- Both development and production builds include the new functionality
