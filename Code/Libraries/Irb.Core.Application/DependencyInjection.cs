using FluentValidation;
using Irb.Core.Application.Common.Abstractions;
using Irb.Core.Application.Common.Security;
using Microsoft.Extensions.DependencyInjection;

namespace Irb.Core.Application;

public static class DependencyInjection
{
    public static IServiceCollection AddApplication(this IServiceCollection services)
    {
        services.AddValidatorsFromAssemblyContaining<ApplicationAssemblyMarker>(
            ServiceLifetime.Scoped,
            includeInternalTypes: true);
        services.AddSingleton(TimeProvider.System);
        services.AddSingleton<IRobotApiKeyGenerator, RobotApiKeyGenerator>();

        return services;
    }
}
