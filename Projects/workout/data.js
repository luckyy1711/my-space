/* Exact workout plan — keep exercise names, sets, reps and rest as supplied. */
window.WORKOUTS = {
  "PUSH A": { muscles:"Chest · Shoulders · Triceps · Abs", exercises:[
    ["Dumbbell Press",3,"8–12",120],["Dumbbell Squeeze Press",2,"10–15",90],["Standing Dumbbell Shoulder Press",2,"8–12",120],["Dumbbell Lateral Raises",2,"12–20",60],["Overhead Dumbbell Tricep Extension",2,"10–15",75],["Lying Dumbbell Tricep Extension",2,"10–15",75],["Reverse Crunch",2,"10–15",45]]},
  "PUSH B": { muscles:"Chest · Triceps · Shoulders · Abs", exercises:[
    ["Push-ups",3,"8–15",90],["Neutral-Grip Dumbbell Floor Press",3,"8–12",120],["Dumbbell Arnold Press",2,"8–12",90],["Dumbbell Lateral Raises",2,"12–20",60],["Close-Grip Dumbbell Floor Press",2,"8–12",90],["Dumbbell Triceps Kickbacks",2,"12–15",60],["Hollow-Body Hold",2,"20–30 sec",45]]},
  "PULL A": { muscles:"Back · Biceps · Core", exercises:[
    ["Single-Arm Dumbbell Row",3,"8–12",90],["Bent-Over Dumbbell Row",3,"8–12",120],["Dumbbell Reverse Fly",2,"12–20",60],["Alternating Supinating Bicep Curls",3,"8–12",75],["Dumbbell Hammer Curl",2,"10–15",75],["Side Plank",2,"30–45 sec",45]]},
  "PULL B": { muscles:"Biceps · Back · Rear Shoulders", exercises:[
    ["Underhand Dumbbell Bent-Over Row",3,"8–12",120],["Single-Arm Elbows-Out Dumbbell Row",2,"10–12",90],["Dumbbell Pullover on Floor",2,"10–15",90],["Dumbbell Reverse Fly",2,"12–20",60],["Concentration Curl",3,"8–12",75],["Cross-Body Hammer Curl",2,"10–15",75]]},
  "LEGS A": { muscles:"Quads · Hamstrings · Glutes · Abs", exercises:[
    ["Goblet Squat",3,"8–12",120],["Dumbbell Romanian Deadlift",3,"8–12",120],["Dumbbell Reverse Lunge",2,"8–12",90],["Standing Dumbbell Calf Raise",3,"12–20",60],["Dumbbell Weighted Crunch",2,"10–15",60]]},
  "LEGS B": { muscles:"Unilateral Leg Strength · Glutes · Core", exercises:[
    ["Dumbbell Split Squat",3,"8–12",90],["Dumbbell Romanian Deadlift",3,"8–12",120],["Dumbbell Sumo Squat",2,"10–15",90],["Dumbbell Glute Bridge",2,"10–15",75],["Single-Leg Calf Raise",3,"12–20",60],["Reverse Crunch",2,"12–15",45],["Dumbbell Suitcase Hold",2,"30–35 sec",60]]}
};
window.SCHEDULE = ["REST DAY","PUSH A","PULL A","LEGS A","PUSH B","PULL B","LEGS B"];
window.WARMUPS = {
  general:[["Jogging in Place","60 sec"],["Arm Circles","30 sec × 2"],["Squats","10 reps"],["Hip Hinges","10 reps"]],
  push:[["Wall push-ups","8 reps"],["Light dumbbell presses","10 reps"]],
  pull:[["Light dumbbell rows","10 reps"]],
  legs:[["Squats","10 reps"],["Reverse lunges","6 per leg"]]
};