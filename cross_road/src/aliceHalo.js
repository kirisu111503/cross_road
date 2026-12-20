// Center and dimensions of each bar, shared by the model and its fragments.
export const haloBars = [
  [0, 0.085, 0.106, 0.237],
  ...[-1, 1].flatMap(s => [
    [s * 0.21, 0.16, 0.384, 0.078],
    [s * 0.365, -0.019, 0.075, 0.42],
    [s * 0.304, -0.193, 0.135, 0.072],
  ]),
]
