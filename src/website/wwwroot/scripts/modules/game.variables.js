//GAME VARIABLES USED IN A GAME INSTANCE
MODULES.GameVariables = (function () {
    var _totalPlayCount = 1;
    var _diceSumTotal = 0;
    var _teams = new TeamArray();
    var _timeIntervalCountDown = 1000; //Modify this value to set how fast the clock counts down for a quarter, 1000 = 1 second, 500 = half second, etc.
    var _kickoffSliderDifficulty = 5; //change to higher number to slow down kick sliders, change to lower number to speed up
    var _penalties = new PenaltiesArray();

    //object constructor for a new teams array, stored in, MODULES.GameVariables.Teams
    function TeamArray() {
        var teamArray = new Array();

        teamArray.push(new MODULES.Constructors.TeamArrayRecord(1, 'cardinals', 'Arizona', 'Cardinals', 'ARI', 'NFC', 'West'));
        teamArray.push(new MODULES.Constructors.TeamArrayRecord(2, 'falcons', 'Atlanta', 'Falcons', 'ATL', 'NFC', 'South'));
        teamArray.push(new MODULES.Constructors.TeamArrayRecord(3, 'ravens', 'Baltimore', 'Ravens', 'BAL', 'AFC', 'North'));
        teamArray.push(new MODULES.Constructors.TeamArrayRecord(4, 'bills', 'Buffalo', 'Bills', 'BUF', 'AFC', 'East'));
        teamArray.push(new MODULES.Constructors.TeamArrayRecord(5, 'panthers', 'Carolina', 'Panthers', 'CAR', 'NFC', 'South'));
        teamArray.push(new MODULES.Constructors.TeamArrayRecord(6, 'bears', 'Chicago', 'Bears', 'CHI', 'NFC', 'North'));
        teamArray.push(new MODULES.Constructors.TeamArrayRecord(7, 'bengals', 'Cincinnati', 'Bengals', 'CIN', 'AFC', 'North'));
        teamArray.push(new MODULES.Constructors.TeamArrayRecord(8, 'browns', 'Cleveland', 'Browns', 'CLE', 'AFC', 'North'));
        teamArray.push(new MODULES.Constructors.TeamArrayRecord(9, 'cowboys', 'Dallas', 'Cowboys', 'DAL', 'NFC', 'East'));
        teamArray.push(new MODULES.Constructors.TeamArrayRecord(10, 'broncos', 'Denver', 'Broncos', 'DEN', 'AFC', 'West'));
        teamArray.push(new MODULES.Constructors.TeamArrayRecord(11, 'lions', 'Detroit', 'Lions', 'DET', 'NFC', 'North'));
        teamArray.push(new MODULES.Constructors.TeamArrayRecord(12, 'packers', 'Green Bay', 'Packers', 'GB', 'NFC', 'North'));
        teamArray.push(new MODULES.Constructors.TeamArrayRecord(13, 'texans', 'Houston', 'Texans', 'HOU', 'AFC', 'South'));
        teamArray.push(new MODULES.Constructors.TeamArrayRecord(14, 'colts', 'Indianapolis', 'Colts', 'IND', 'AFC', 'South'));
        teamArray.push(new MODULES.Constructors.TeamArrayRecord(15, 'jaguars', 'Jacksonville', 'Jaguars', 'JAX', 'AFC', 'South'));
        teamArray.push(new MODULES.Constructors.TeamArrayRecord(16, 'chiefs', 'Kansas City', 'Chiefs', 'KC', 'AFC', 'West'));
        teamArray.push(new MODULES.Constructors.TeamArrayRecord(17, 'chargers', 'Los Angeles', 'Chargers', 'LAC', 'AFC', 'West'));
        teamArray.push(new MODULES.Constructors.TeamArrayRecord(18, 'rams', 'Los Angeles', 'Rams', 'LAR', 'NFC', 'West'));
        teamArray.push(new MODULES.Constructors.TeamArrayRecord(19, 'dolphins', 'Miami', 'Dolphins', 'MIA', 'AFC', 'East'));
        teamArray.push(new MODULES.Constructors.TeamArrayRecord(20, 'vikings', 'Minnesota', 'Vikings', 'MIN', 'NFC', 'North'));
        teamArray.push(new MODULES.Constructors.TeamArrayRecord(21, 'patriots', 'New England', 'Patriots', 'NE', 'AFC', 'East'));
        teamArray.push(new MODULES.Constructors.TeamArrayRecord(22, 'saints', 'New Orleans', 'Saints', 'NO', 'NFC', 'South'));
        teamArray.push(new MODULES.Constructors.TeamArrayRecord(23, 'giants', 'New York', 'Giants', 'NYG', 'NFC', 'East'));
        teamArray.push(new MODULES.Constructors.TeamArrayRecord(24, 'jets', 'New York', 'Jets', 'NYJ', 'AFC', 'East'));
        teamArray.push(new MODULES.Constructors.TeamArrayRecord(25, 'raiders', 'Las Vegas', 'Raiders', 'LV', 'AFC', 'West'));
        teamArray.push(new MODULES.Constructors.TeamArrayRecord(26, 'eagles', 'Philadelphia', 'Eagles', 'PHI', 'NFC', 'East'));
        teamArray.push(new MODULES.Constructors.TeamArrayRecord(27, 'steelers', 'Pittsburgh', 'Steelers', 'PIT', 'AFC', 'North'));
        teamArray.push(new MODULES.Constructors.TeamArrayRecord(28, 'forty-niners', 'San Francisco', '49ers', 'SF', 'NFC', 'West'));
        teamArray.push(new MODULES.Constructors.TeamArrayRecord(29, 'seahawks', 'Seattle', 'Seahawks', 'SEA', 'NFC', 'West'));
        teamArray.push(new MODULES.Constructors.TeamArrayRecord(30, 'buccaneers', 'Tampa Bay', 'Buccaneers', 'TB', 'NFC', 'South'));
        teamArray.push(new MODULES.Constructors.TeamArrayRecord(31, 'titans', 'Tennessee', 'Titans', 'TEN', 'AFC', 'South'));
        teamArray.push(new MODULES.Constructors.TeamArrayRecord(32, 'commanders', 'Washington', 'Commanders', 'WAS', 'NFC', 'East'));

        teamArray = teamArray.sort((a, b) => a.teamCity.localeCompare(b.teamCity) || a.teamMascot.localeCompare(b.teamMascot));

        return teamArray;
    }

    function PenaltiesArray() {
        var penaltyArray = new Array();
        //read the enums off MODULES (populated by lookup.types.js) with plain-string
        //fallbacks, so this table never crashes when a bundle order loads it first
        var sideOfBall = (typeof MODULES !== 'undefined' && MODULES !== null && MODULES.PENALTY_SIDE_OF_BALL_TYPES) || { OFFENSE: 'OFFENSE', DEFENSE: 'DEFENSE', ANY: 'ANY' };
        var penaltyKind = (typeof MODULES !== 'undefined' && MODULES !== null && MODULES.PENALTY_TYPES) || { PRESNAP: 'PRESNAP', PASS: 'PASS', GENERAL: 'GENERAL' };

        penaltyArray.push({ name: 'False Start', yards: 5, penaltySideOfBall: sideOfBall.OFFENSE, penaltyType: penaltyKind.PRESNAP, chance: MODULES.Constants.FALSE_START_CHANCE_PERCENT, automaticFirstDown: false });
        penaltyArray.push({ name: 'Offside', yards: 5, penaltySideOfBall: sideOfBall.ANY, penaltyType: penaltyKind.PRESNAP, chance: MODULES.Constants.OFFSIDE_CHANCE_PERCENT, automaticFirstDown: false });
        penaltyArray.push({ name: 'Defensive Pass Interference', yards: 15, penaltySideOfBall: sideOfBall.DEFENSE, penaltyType: penaltyKind.PASS, chance: MODULES.Constants.DEFENSIVE_PASS_INTERFERENCE_CHANCE_PERCENT, automaticFirstDown: true });
        penaltyArray.push({ name: 'Offensive Pass Interference', yards: 10, penaltySideOfBall: sideOfBall.OFFENSE, penaltyType: penaltyKind.PASS, chance: MODULES.Constants.OFFENSIVE_PASS_INTERFERENCE_CHANCE_PERCENT, automaticFirstDown: false });
        penaltyArray.push({ name: 'Holding', yards: 10, penaltySideOfBall: sideOfBall.ANY, penaltyType: penaltyKind.GENERAL, chance: MODULES.Constants.HOLDING_CHANCE_PERCENT, automaticFirstDown: false });
        penaltyArray.push({ name: 'Roughing the Passer', yards: 15, penaltySideOfBall: sideOfBall.DEFENSE, penaltyType: penaltyKind.PASS, chance: MODULES.Constants.ROUGHING_THE_PASSER_CHANCE_PERCENT, automaticFirstDown: true });
        penaltyArray.push({ name: 'Personal Foul', yards: 15, penaltySideOfBall: sideOfBall.ANY, penaltyType: penaltyKind.GENERAL, chance: MODULES.Constants.PERSONAL_FOUL_CHANCE_PERCENT, automaticFirstDown: true });
        penaltyArray.push({ name: 'Tripping', yards: 10, penaltySideOfBall: sideOfBall.ANY, penaltyType: penaltyKind.GENERAL, chance: MODULES.Constants.TRIPPING_CHANCE_PERCENT, automaticFirstDown: false });
        penaltyArray.push({ name: 'Clipping', yards: 15, penaltySideOfBall: sideOfBall.ANY, penaltyType: penaltyKind.GENERAL, chance: MODULES.Constants.CLIPPING_CHANCE_PERCENT, automaticFirstDown: false });
        penaltyArray.push({ name: 'Face Mask', yards: 15, penaltySideOfBall: sideOfBall.ANY, penaltyType: penaltyKind.GENERAL, chance: MODULES.Constants.FACE_MASK_CHANCE_PERCENT, automaticFirstDown: true });
        penaltyArray.push({ name: 'Illegal Formation', yards: 5, penaltySideOfBall: sideOfBall.OFFENSE, penaltyType: penaltyKind.PRESNAP, chance: MODULES.Constants.ILLEGAL_FORMATION_CHANCE_PERCENT, automaticFirstDown: false });
        penaltyArray.push({ name: 'Unsportsmanlike Conduct', yards: 15, penaltySideOfBall: sideOfBall.ANY, penaltyType: penaltyKind.GENERAL, chance: MODULES.Constants.UNSPORTSMANLIKE_CONDUCT_CHANCE_PERCENT, automaticFirstDown: false });
        penaltyArray.push({ name: 'Delay of Game', yards: 5, penaltySideOfBall: sideOfBall.OFFENSE, penaltyType: penaltyKind.PRESNAP, automaticFirstDown: false }); //dead-ball call - always enforced, no chance roll
        penaltyArray.push({ name: 'Intentional Grounding', yards: 10, penaltySideOfBall: sideOfBall.OFFENSE, penaltyType: penaltyKind.PASS, automaticFirstDown: false }); //spot foul off a throwaway - always enforced on the roll, no chance roll

        return penaltyArray;
    }

    return {
        TotalPlayCount: _totalPlayCount,
        DiceSumTotal: _diceSumTotal,
        Teams: _teams,
        TimeIntervalCountDown: _timeIntervalCountDown,
        KickoffSliderDifficulty: _kickoffSliderDifficulty,
        Penalties: _penalties
    };

})();