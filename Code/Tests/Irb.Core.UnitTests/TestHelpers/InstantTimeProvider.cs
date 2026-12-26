namespace Irb.Core.UnitTests.TestHelpers;

/// <summary>Lets every delay end at once, so tests with waiting stay fast.</summary>
internal sealed class InstantTimeProvider : TimeProvider
{
    public override ITimer CreateTimer(TimerCallback callback, object? state, TimeSpan dueTime, TimeSpan period) =>
        base.CreateTimer(callback, state, TimeSpan.Zero, period);
}
