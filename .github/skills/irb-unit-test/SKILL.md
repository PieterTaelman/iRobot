---
name: irb-unit-test
description: Use when writing backend unit tests in Irb.Core.UnitTests (MSTest, Shouldly, Moq).
---

# IRobot Unit Test Checklist

- `[TestClass] public sealed class <Subject>Tests`, method names `Method_State_Expected`.
- Arrange / Act / Assert with Shouldly and Moq.
- Use `FixedTimeProvider` (never real wall clock).
- For `ValueTask` handlers inside `Should.ThrowAsync`, append `.AsTask()`.
- No database, HTTP or filesystem access.
