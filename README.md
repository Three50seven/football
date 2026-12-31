# football
JavaScript Football game

## Team picker

Drag the team strip with a mouse and release to coast, or swipe using native touch
scrolling. Dragging does not select a team; clicking or keyboard activation does.
The edge chevrons scroll in either direction and support Enter and Space.
Reduced-motion preferences disable momentum and smooth arrow scrolling.

## Playoffs

The **Playoffs** button generates a random 17-game season, seeds seven teams per
conference using the rules in [PLAYOFFS.md](.docs/PLAYOFFS.md), and shows the
bracket through the Super Bowl. Each matchup can be played on the game screen or
simulated; **Sim Round** and **Sim All** finish several at once. Playoff games use
playoff overtime and cannot end tied, and the Super Bowl has no home advantage.
Playoff seasons are saved as JSON in the browser's local storage. The season
selector defaults to the current year and lists seasons saved in that browser;
previous years can be viewed without changing their results. Each season's
bracket, game results and standings remain available after reloading the page.
Standings show overall and division winning percentages to three decimal places,
counting ties as half a win. **New Season** creates or opens the following year.
The gear icon opens admin settings for downloading or importing version 1 JSON
backups and resetting saved playoff history. Reset requires confirmation and
only removes playoff history from this browser.

Tiebreakers cover head-to-head, division and conference records, common games,
strength of victory and schedule, net points and a coin toss. Touchdown-based
tiebreakers are not modeled.

## Accidental refresh

Pull-to-refresh is disabled where the browser supports overscroll behavior, while
normal scrolling remains available. Once a team is selected or game data exists,
the browser may also warn before a reload or navigation discards it. Mobile
browsers do not always show this warning, so it is not a substitute for saving.

## Penalty statistics

Accepted penalties are charged to the team that committed the foul. Penalty yards
against that team are displayed as negative yards, separately from rushing and
passing yards. Both stats tables show whether the team's fouls were committed on
offense, defense, or both.

A defensive penalty retains the offense's valid play yardage and adds the enforced
penalty yards to field movement, stopping short of the goal line. An accepted
offensive penalty wipes the play yardage. Declined penalties do not add penalty
counts or yards.

## Team statistics

The pause menu and gameplay stats use the same vertically scrolling comparison:
one row per stat, with home and away columns showing team names and logos in a
sticky header.

Other Game Info starts collapsed. Its keyboard-accessible Expand/Collapse control
reveals the team comparison in a single scroll area, with no nested scrollbars.

Game and simulation box scores share a responsive card layout with team logos,
quarter-by-quarter scoring, overtime, and highlighted totals. All scoring columns
remain visible on mobile, with team names wrapping to fit.

Play history uses vertically scrolling cards in gameplay and the pause menu.
Each card shows the team logo, quarter and clock, full play result, and a
responsive detail grid for down, drive play, yardage, ball spot, possession time,
and score. Plays remain newest first.

Both stats tables include fumbles lost and interceptions thrown by each team,
and sacks and tackles credited to its defense. Lost muffed punts count as fumbles
lost; turnovers on downs, missed kicks, and two-point tries do not count as
fumbles lost or interceptions thrown.

Tackles count in-bounds runs and completed passes stopped by the defense,
including sacks and stops on downs. Touchdowns, incompletions, out-of-bounds
plays, live-ball turnovers, spikes, and plays with accepted penalties do not
credit a tackle or sack. Sacks are the game's negative-yardage pass plays.

Total yards are rushing yards plus net passing yards (including sack losses),
excluding penalty and special-teams yardage.
