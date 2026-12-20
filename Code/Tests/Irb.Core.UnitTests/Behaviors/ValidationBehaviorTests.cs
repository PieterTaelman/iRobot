using FluentValidation;
using Irb.Core.Application.Common.Behaviors;
using Mediator;
using Shouldly;

namespace Irb.Core.UnitTests.Behaviors;

[TestClass]
public sealed class ValidationBehaviorTests
{
    public sealed record DummyCommand(string Value) : ICommand<string>;

    private sealed class DummyValidator : AbstractValidator<DummyCommand>
    {
        public DummyValidator()
        {
            RuleFor(x => x.Value).NotEmpty();
        }
    }

    [TestMethod]
    public async Task Handle_InvalidMessage_ThrowsValidationExceptionWithoutCallingNext()
    {
        // Arrange
        var behavior = new ValidationBehavior<DummyCommand, string>([new DummyValidator()]);
        var nextCalled = false;

        // Act & Assert
        var ex = await Should.ThrowAsync<ValidationException>(() =>
            behavior.Handle(
                new DummyCommand(string.Empty),
                (_, _) =>
                {
                    nextCalled = true;
                    return ValueTask.FromResult("ok");
                },
                CancellationToken.None).AsTask());

        nextCalled.ShouldBeFalse();
        ex.Errors.ShouldContain(e => e.PropertyName == nameof(DummyCommand.Value));
    }

    [TestMethod]
    public async Task Handle_ValidMessage_CallsNext()
    {
        // Arrange
        var behavior = new ValidationBehavior<DummyCommand, string>([new DummyValidator()]);

        // Act
        var result = await behavior.Handle(
            new DummyCommand("hello"),
            (_, _) => ValueTask.FromResult("ok"),
            CancellationToken.None);

        // Assert
        result.ShouldBe("ok");
    }
}
