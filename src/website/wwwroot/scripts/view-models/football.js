//POTENTIAL GAME ENGINES TO ANIMATE FIELD: https://gist.github.com/bebraw/768272
//START_HERE TAG IS USED TO MARK WHERE I LEFT OFF IN DEV:

//DOCUMENT READY FUNCTION:
$(function () {   

    ko.applyBindings();

    UTILITIES.initHorizontalScroller('.team-select-container', {
        previousButton: '.team-scroll-arrow-left',
        nextButton: '.team-scroll-arrow-right'
    });

    function confirmLeavingGame(event) {
        event.preventDefault();
        event.returnValue = '';
    }

    var warningAttached = false;
    function updateLeaveWarning() {
        var hasGameData = homeTeamID() > 0 || awayTeamID() > 0 ||
            gameStarted() || simHistory().length > 0 || playoffView() !== null;
        if (hasGameData && !warningAttached) {
            window.addEventListener('beforeunload', confirmLeavingGame);
            warningAttached = true;
        } else if (!hasGameData && warningAttached) {
            window.removeEventListener('beforeunload', confirmLeavingGame);
            warningAttached = false;
        }
    }

    homeTeamID.subscribe(updateLeaveWarning);
    awayTeamID.subscribe(updateLeaveWarning);
    gameStarted.subscribe(updateLeaveWarning);
    simHistory.subscribe(updateLeaveWarning);
    playoffView.subscribe(updateLeaveWarning);
    updateLeaveWarning();
}); //END DOCUMENT READY FUNCTION