using Irb.Core.Domain.Common;
using Irb.Core.Domain.Runs;
using Irb.Core.Domain.Schedules;
using Irb.Core.UnitTests.TestHelpers;
using Shouldly;

namespace Irb.Core.UnitTests.Domain;

[TestClass]
public sealed class CleaningRunAndScheduleTests
{
    [TestMethod]
    public void CleaningRun_ValidLifecycle_FinishesCleanly()
    {
        var run = CleaningRun.Request(
            Guid.CreateVersion7(),
            Guid.CreateVersion7(),
            1,
            [Guid.CreateVersion7()],
            true,
            RobotTestData.FixedNow,
            "tester");

        run.MarkRunning(RobotTestData.FixedNow.AddSeconds(2), "robot");
        run.Finish(12345, 2, 96.4, [new(0, 0), new(500, 0)], RobotTestData.FixedNow.AddMinutes(5), "robot");

        run.Status.ShouldBe(CleaningRunStatus.Finished);
        run.CoveragePercent.ShouldBe(96.4);
        run.Trail!.Count.ShouldBe(2);
    }

    [TestMethod]
    public void CleaningRun_FinishTwice_ThrowsDomainException()
    {
        var run = CleaningRun.Request(
            Guid.CreateVersion7(),
            Guid.CreateVersion7(),
            1,
            [Guid.CreateVersion7()],
            true,
            RobotTestData.FixedNow,
            "tester");
        run.Finish(100, 0, 100, [], RobotTestData.FixedNow.AddMinutes(1), "robot");

        Should.Throw<DomainException>(() =>
            run.Abort("too late", 100, 0, 100, [], RobotTestData.FixedNow.AddMinutes(2), "robot"));
    }

    [TestMethod]
    public void Schedule_IsDueAt_RespectsBelgianTimeAndDeduplicatesSameMinute()
    {
        var tz = TimeZoneInfo.FindSystemTimeZoneById("Europe/Brussels");
        // 2026-12-20 is a Sunday (UTC+1 in December). 09:30 Brussels = 08:30 UTC.
        var utc = new DateTimeOffset(2026, 12, 20, 8, 30, 10, TimeSpan.Zero);
        var sundayMask = 1 << (int)DayOfWeek.Sunday;

        var schedule = Schedule.Create(
            Guid.CreateVersion7(),
            "Morning clean",
            sundayMask,
            new TimeOnly(9, 30),
            [Guid.CreateVersion7()],
            true,
            true,
            utc.AddDays(-1),
            "tester");

        schedule.IsDueAt(utc, tz).ShouldBeTrue();
        schedule.MarkTriggered(utc);
        schedule.IsDueAt(utc.AddSeconds(30), tz).ShouldBeFalse();
        schedule.IsDueAt(utc.AddDays(7), tz).ShouldBeTrue();
    }

    [TestMethod]
    public void Schedule_ZeroDays_ThrowsDomainException()
    {
        Should.Throw<DomainException>(() =>
            Schedule.Create(
                Guid.CreateVersion7(),
                "Bad",
                0,
                new TimeOnly(8, 0),
                [Guid.CreateVersion7()],
                true,
                true,
                RobotTestData.FixedNow,
                "tester"));
    }
}
